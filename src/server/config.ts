/* Settings from environment variables. docs/self-hosting.md explains each one. */
import { resolve } from "node:path";

export interface Config {
  port: number;
  /** Which network to listen on. "127.0.0.1" is only this computer. */
  host: string;
  dataFolder: string;
  /** The address people type, such as "https://ops.example.com". Empty when not set. */
  publicUrl: string;
  /** Believe the address a proxy in front of the server reports. */
  trustProxy: boolean;
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const port = Number(env.PORT ?? 4360);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(`PORT must be a number up to 65535, not "${env.PORT}".`);
  }
  const publicUrl = env.PUBLIC_URL ?? "";
  if (publicUrl && URL.parse(publicUrl)?.origin !== publicUrl) {
    throw new Error(
      "PUBLIC_URL must look like https://ops.example.com, without a slash at the end.",
    );
  }
  return {
    port,
    host: env.HOST ?? "127.0.0.1",
    dataFolder: resolve(env.DATA_FOLDER ?? "data"),
    publicUrl,
    trustProxy: env.TRUST_PROXY === "1",
  };
}
