/**
 * P-rossa 0.1.4 — persistent history for the real lab chat controller.
 *
 * Two layers are covered:
 *  1. `server/chat-store.ts` directly (WAL pin, round-trip, restart, integrity,
 *     checkpoint, `configureSqlite` overrides, default limit).
 *  2. The production `/lab/api/chat` controller (imported from `server/lab.ts`)
 *     over real sockets with an injected disposable database: live messages
 *     persist, and a reconnecting socket receives `type: "history"` frames that
 *     are distinguishable from live `type: "message"` frames.
 *
 * Every database lives in a fresh `os.tmpdir()` directory (never `./data`) and
 * the shared store is closed/reset between tests, so runs are repeatable and
 * never touch the production chat file.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  Rossa,
  configureSqlite,
  sqliteIntegrityCheck,
  sqliteWalCheckpoint,
} from "rossa";
import { labSocketControllers } from "../../server/lab";
import {
  CHAT_DB_FILE,
  DEFAULT_HISTORY_LIMIT,
  chatMessagesSchema,
  closeChatStore,
  getChatStore,
  openChatStore,
  resetChatStoreFile,
  setChatStoreFile,
} from "../../server/chat-store";
import { startServer, type TestServer } from "../helpers/server";
import { WsProbe, wsBase } from "../fixtures/ws-app";

/** Production lab topic; `server/lab.ts` hardcodes it. */
const TOPIC = "lab-chat";

const tempDirs: string[] = [];
const sockets: WsProbe[] = [];
let server: TestServer;

/** Fresh absolute database path inside a per-test temp directory. */
function tempDb(label: string): string {
  const dir = mkdtempSync(join(tmpdir(), `chat-history-${label}-`));
  tempDirs.push(dir);
  return join(dir, "chat.sqlite");
}

async function connect(nickname: string): Promise<WsProbe> {
  const probe = await WsProbe.connect(
    `${wsBase(server.url)}/lab/api/chat?nickname=${encodeURIComponent(nickname)}`,
  );
  sockets.push(probe);
  const joinFrame = await probe.nextType("join");
  expect(joinFrame.json?.nickname).toBe(nickname);
  return probe;
}

beforeAll(async () => {
  const app = new Rossa();
  app.registerWSS(...labSocketControllers);
  server = await startServer(app);
});

beforeEach(async () => {
  await closeChatStore();
  setChatStoreFile(tempDb("shared"));
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets.length = 0;
  // Let close hooks and any in-flight replay/persist finish before release.
  await Bun.sleep(150);
  await closeChatStore();
});

afterAll(async () => {
  await server.close();
  resetChatStoreFile();
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("chat store SQLite setup", () => {
  test("pins the production database path without touching it", () => {
    expect(CHAT_DB_FILE).toBe(resolve(process.cwd(), "data", "chat.sqlite"));
    expect(DEFAULT_HISTORY_LIMIT).toBe(50);
  });

  test("file-backed store reports WAL, NORMAL sync, and the documented defaults", async () => {
    const file = tempDb("wal");
    const store = await openChatStore(file);
    try {
      expect(store.file).toBe(resolve(file));
      expect(existsSync(file)).toBe(true);

      expect(store.info.journalMode).toBe("wal");
      expect(store.info.synchronous).toBe(1);
      expect(store.info.busyTimeoutMs).toBe(5000);
      expect(store.info.foreignKeys).toBe(true);

      const pragma = (await store.db.unsafe("PRAGMA journal_mode")) as Array<
        Record<string, unknown>
      >;
      expect(String(pragma[0]?.journal_mode).toLowerCase()).toBe("wal");

      const schema = (await store.db.unsafe(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'chat_messages'",
      )) as Array<Record<string, unknown>>;
      expect(schema.map((row) => String(row.name))).toEqual(["chat_messages"]);
    } finally {
      await store.close();
    }
  });

  test("declares the (topic, id) index and AUTOINCREMENT DDL", async () => {
    // rossa 0.1.5: the index moved from ad-hoc SQL to the schema `indices`
    // option, and `serial().autoIncrement()` renders `PRIMARY KEY AUTOINCREMENT`.
    const schema = chatMessagesSchema();
    const ddl = schema.createSQL();
    expect(ddl).toContain('"id" INTEGER PRIMARY KEY AUTOINCREMENT');
    expect(ddl).toContain(
      'CREATE INDEX IF NOT EXISTS "chat_messages_topic_id" ON "chat_messages" ("topic", "id");',
    );

    const file = tempDb("indices");
    const store = await openChatStore(file);
    try {
      const indexes = (await store.db.unsafe("PRAGMA index_list('chat_messages')")) as Array<
        Record<string, unknown>
      >;
      expect(indexes.map((index) => String(index.name))).toContain("chat_messages_topic_id");
      expect(indexes.find((index) => String(index.name) === "chat_messages_topic_id")?.unique).toBe(
        0,
      );

      const columns = (await store.db.unsafe(
        "PRAGMA index_info('chat_messages_topic_id')",
      )) as Array<Record<string, unknown>>;
      expect(columns.map((column) => String(column.name))).toEqual(["topic", "id"]);
    } finally {
      await store.close();
    }

    // `repo.create()` is idempotent: reopening the same file is a no-op.
    const reopened = await openChatStore(file);
    await reopened.close();
  });

  test("save/recent round-trip, chronological order, and topic filtering", async () => {
    const store = await openChatStore(tempDb("roundtrip"));
    try {
      await store.save("alpha", "alice", "one");
      await store.save("alpha", "alice", "two");
      await store.save("alpha", "bob", "three");
      await store.save("beta", "carol", "elsewhere");

      const alpha = await store.recent("alpha");
      expect(alpha.map((row) => row.text)).toEqual(["one", "two", "three"]);
      expect(alpha.map((row) => row.nickname)).toEqual(["alice", "alice", "bob"]);
      expect(alpha.map((row) => row.id)).toEqual([1, 2, 3]);
      expect(Number.isNaN(Date.parse(alpha[0]!.createdAt))).toBe(false);

      const lastTwo = await store.recent("alpha", 2);
      expect(lastTwo.map((row) => row.text)).toEqual(["two", "three"]);

      expect((await store.recent("beta")).map((row) => row.text)).toEqual(["elsewhere"]);
      expect(await store.recent("missing")).toEqual([]);
    } finally {
      await store.close();
    }
  });

  test("recent() defaults to the newest 50 rows", async () => {
    const store = await openChatStore(tempDb("limit"));
    try {
      const total = DEFAULT_HISTORY_LIMIT + 5;
      for (let index = 1; index <= total; index += 1) {
        await store.save("busy", "writer", `m${index}`);
      }
      const rows = await store.recent("busy");
      expect(rows).toHaveLength(DEFAULT_HISTORY_LIMIT);
      expect(rows[0]?.text).toBe(`m${total - DEFAULT_HISTORY_LIMIT + 1}`);
      expect(rows.at(-1)?.text).toBe(`m${total}`);
    } finally {
      await store.close();
    }
  });

  test("intact rows survive closing and reopening the same file", async () => {
    const file = tempDb("restart");
    const first = await openChatStore(file);
    await first.save(TOPIC, "alice", "before restart");
    await first.close();

    const second = await openChatStore(file);
    try {
      const rows = await second.recent(TOPIC);
      expect(rows.map((row) => row.text)).toEqual(["before restart"]);
      expect(rows[0]?.nickname).toBe("alice");
    } finally {
      await second.close();
    }
  });

  test("integrity check is ok and WAL checkpoint reports frame counters", async () => {
    const store = await openChatStore(tempDb("integrity"));
    try {
      await store.save(TOPIC, "alice", "checkpoint me");

      const integrity = await sqliteIntegrityCheck(store.db);
      expect(integrity.ok).toBe(true);
      expect(integrity.messages).toEqual(["ok"]);

      const passive = await sqliteWalCheckpoint(store.db);
      expect(passive.busy).toBe(0);
      expect(Number.isInteger(passive.log)).toBe(true);
      expect(Number.isInteger(passive.checkpointed)).toBe(true);
      expect(passive.checkpointed).toBeGreaterThanOrEqual(0);
      expect(passive.checkpointed).toBeLessThanOrEqual(passive.log);

      const truncated = await sqliteWalCheckpoint(store.db, "TRUNCATE");
      expect(truncated.busy).toBe(0);
      expect(Number.isInteger(truncated.log)).toBe(true);
      expect(Number.isInteger(truncated.checkpointed)).toBe(true);
    } finally {
      await store.close();
    }
  });

  test("configureSqlite overrides are observable and WAL survives them", async () => {
    const store = await openChatStore(tempDb("configure"));
    try {
      const info = await configureSqlite(store.db, {
        synchronous: "OFF",
        busyTimeoutMs: 1234,
        foreignKeys: false,
      });
      expect(info.journalMode).toBe("wal");
      expect(info.synchronous).toBe(0);
      expect(info.busyTimeoutMs).toBe(1234);
      expect(info.foreignKeys).toBe(false);

      // Bun SQL's SQLite driver rejects comma-separated PRAGMAs, so read one
      // setting per statement.
      const synchronous = (await store.db.unsafe("PRAGMA synchronous")) as Array<
        Record<string, unknown>
      >;
      const foreignKeys = (await store.db.unsafe("PRAGMA foreign_keys")) as Array<
        Record<string, unknown>
      >;
      const busyTimeout = (await store.db.unsafe("PRAGMA busy_timeout")) as Array<
        Record<string, unknown>
      >;
      expect(Number(synchronous[0]?.synchronous)).toBe(0);
      expect(Number(foreignKeys[0]?.foreign_keys)).toBe(0);
      expect(Number(busyTimeout[0]?.timeout)).toBe(1234);

      const restored = await configureSqlite(store.db);
      expect(restored.journalMode).toBe("wal");
      expect(restored.synchronous).toBe(1);
      expect(restored.busyTimeoutMs).toBe(5000);
      expect(restored.foreignKeys).toBe(true);
    } finally {
      await store.close();
    }
  });
});

describe("lab chat persistence and replay", () => {
  test("two live clients exchange messages and both rows are persisted", async () => {
    const alice = await connect("alice-live");
    const bob = await connect("bob-live");

    alice.send({ type: "message", message: "hello from alice" });
    const aliceEcho = await alice.nextType("message");
    expect(aliceEcho.json).toMatchObject({ nickname: "alice-live", message: "hello from alice" });
    const bobInbox = await bob.nextType("message");
    expect(bobInbox.json).toMatchObject({ nickname: "alice-live", message: "hello from alice" });

    bob.send({ type: "message", message: "hello from bob" });
    await bob.nextType("message");
    await alice.nextType("message");

    const store = await getChatStore();
    const rows = await store.recent(TOPIC);
    expect(rows.map((row) => row.text)).toEqual(["hello from alice", "hello from bob"]);
    expect(rows.map((row) => row.nickname)).toEqual(["alice-live", "bob-live"]);
  });

  test("a reconnecting socket receives prior messages as distinct history frames", async () => {
    const alice = await connect("alice-replay");
    alice.send({ type: "message", message: "before reconnect" });
    await alice.nextType("message");
    alice.close();
    await alice.waitClose();
    await Bun.sleep(150);

    const bob = await connect("bob-replay");
    const replay = await bob.nextType("history");
    expect(replay.json).toMatchObject({
      type: "history",
      replay: true,
      nickname: "alice-replay",
      message: "before reconnect",
    });
    expect(Number.isInteger(replay.json?.id)).toBe(true);
    expect(typeof replay.json?.at).toBe("number");

    // The live stream keeps the original frame contract.
    bob.send({ type: "message", message: "live after replay" });
    const live = await bob.nextType("message");
    expect(live.json).toMatchObject({ type: "message", message: "live after replay" });
    expect(live.json?.replay).toBeUndefined();
  });

  test("replay is scoped to the joined topic and does not include foreign rows", async () => {
    const store = await getChatStore();
    await store.save(TOPIC, "alice-scope", "in this room");
    await store.save("another-room", "ghost", "not for you");

    const bob = await connect("bob-scope");
    const replay = await bob.nextType("history");
    expect(replay.json?.message).toBe("in this room");

    const rest = await bob.quiet(300);
    expect(rest.filter((message) => message.json?.type === "history")).toEqual([]);
  });

  test("blank messages are not persisted and long text is capped at 500 chars", async () => {
    const alice = await connect("alice-limits");

    alice.send({ type: "message", message: "    " });
    await Bun.sleep(150);
    expect(await (await getChatStore()).recent(TOPIC)).toEqual([]);

    const long = "x".repeat(600);
    alice.send({ type: "message", message: long });
    const echo = await alice.nextType("message");
    expect(echo.json?.message).toHaveLength(500);

    const rows = await (await getChatStore()).recent(TOPIC);
    expect(rows.map((row) => row.text)).toEqual(["x".repeat(500)]);
  });

  test("history survives a store close/reopen on the shared file", async () => {
    const alice = await connect("alice-restart-chat");
    alice.send({ type: "message", message: "remember me" });
    await alice.nextType("message");
    alice.close();
    await alice.waitClose();
    await Bun.sleep(150);

    const shared = await getChatStore();
    const file = shared.file;
    await closeChatStore();
    setChatStoreFile(file);

    const bob = await connect("bob-restart-chat");
    const replay = await bob.nextType("history");
    expect(replay.json?.message).toBe("remember me");
    expect(replay.json?.nickname).toBe("alice-restart-chat");
  });
});
