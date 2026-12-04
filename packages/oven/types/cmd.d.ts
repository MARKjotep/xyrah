export type CmdResult = {
    exitCode: number;
    stdout: string;
    stderr: string;
};
/** An argv command failed to start or did not exit successfully. */
export declare class CmdError extends Error {
    readonly command: string[];
    readonly exitCode: number | null;
    readonly stdout: string;
    readonly stderr: string;
    constructor(command: string[], message: string, result?: {
        exitCode?: number | null;
        stdout?: string;
        stderr?: string;
    }, options?: ErrorOptions);
}
/** Run a checked command without a shell and capture both output streams. */
export declare function Cmd(command: string[], log?: boolean): Promise<CmdResult>;
/** Run the legacy semicolon-separated commands sequentially. */
export declare function Cmd(command: string, log?: boolean): Promise<void>;
