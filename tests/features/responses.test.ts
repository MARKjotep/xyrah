/**
 * Features 6 and 8 — multipart MIME preservation and documented rejection
 * shapes (`security()`, OPTIONS 204 + `Allow`, `errorHandler` plain-text 500).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import { makeGuardsApp } from "./ossa-fixture";

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  server = await startServer(makeGuardsApp());
  client = makeClient(server.url);
});

afterAll(async () => {
  if (server) await server.close();
});

interface UploadedFile {
  name: string;
  type: string;
  size: number;
  bytes: number[];
}

describe("multipart preserves upload MIME metadata", () => {
  test("File.type keeps the declared part content type", async () => {
    const form = new FormData();
    form.set("title", "report");
    form.set(
      "attachment",
      new File([new Uint8Array([1, 2, 3, 4])], "photo.bin", {
        type: "application/octet-stream",
      }),
    );

    const res = await client.post("/form/multipart", form);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { form: { title: string; attachment: UploadedFile } };
    expect(body.form.title).toBe("report");
    expect(body.form.attachment).toEqual({
      name: "photo.bin",
      type: "application/octet-stream",
      size: 4,
      bytes: [1, 2, 3, 4],
    });
  });

  test("custom media types survive the multipart roundtrip", async () => {
    const form = new FormData();
    form.set(
      "notes",
      new File(["hello"], "notes.txt", { type: "text/x-feature-test" }),
    );

    const res = await client.post("/form/multipart", form);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { form: { notes: UploadedFile } };
    expect(body.form.notes.type).toBe("text/x-feature-test");
    expect(body.form.notes.name).toBe("notes.txt");
    expect(body.form.notes.size).toBe(5);
    expect(body.form.notes.bytes).toEqual([104, 101, 108, 108, 111]);
  });
});

describe("documented guard rejection shapes", () => {
  test("security() emits exactly the documented default headers", async () => {
    const res = await client.get("/response/security");

    expect(res.status).toBe(200);
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    // CSP/HSTS and friends are opt-in, not defaults.
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("strict-transport-security")).toBeNull();
  });

  test("OPTIONS is answered by the base Methods handler with 204 + Allow", async () => {
    const res = await client.request("OPTIONS", "/method/get-only");

    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    const allow = res.headers.get("allow") ?? "";
    expect(allow).toContain("GET");
    expect(allow).toContain("OPTIONS");
  });

  test("unimplemented methods fall through to 404 (HEAD, POST)", async () => {
    const head = await client.request("HEAD", "/method/get-only");
    const post = await client.request("POST", "/method/get-only");

    expect(head.status).toBe(404);
    expect(post.status).toBe(404);
  });

  test("errorHandler answers 500 text/plain, not JSON", async () => {
    const res = await client.get("/response/throw");

    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("text/plain");
    expect(res.headers.get("content-type")).not.toContain("application/json");
    expect(await res.text()).toBe("Internal Server Error");
  });
});
