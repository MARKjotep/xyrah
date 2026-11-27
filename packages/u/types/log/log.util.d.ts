declare class Logger {
    private name;
    constructor(name: string);
    log: (...args: any[]) => void;
    set i(a: any);
}
export declare class log {
    static logger: <T extends abstract new (...args: any) => any>(ctx: InstanceType<T> | string) => Logger;
    static set f(a: any);
    static set i(a: any);
    static set e(a: any);
    static set w(a: any);
    static set d(a: any);
    static get d(): any;
}
export {};
