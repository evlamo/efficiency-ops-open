/** Why a request was turned down. The server maps each kind to a status code. */
export type RefusalKind =
  "invalid" | "signedOut" | "forbidden" | "missing" | "conflict" | "tooMany" | "full";

/** What a screen can do with a refusal, besides showing its words. */
export interface RefusalAbout {
  /** What the person had on screen has changed, so the screen should read it again. */
  isStale?: true;
  /** Someone else is signed in than the person the screen was drawn for. */
  isOtherPerson?: true;
  /** The record to look at, such as "time/abc". Only for someone who may see it. */
  ref?: string;
}

/** An expected "no", with words meant for the person using the app. Anything else thrown is a bug. */
export class Refusal extends Error {
  readonly kind: RefusalKind;
  /** Messages for single fields, by path, such as "lines.0.quantity". */
  readonly fields: Record<string, string>;
  readonly about: RefusalAbout;

  constructor(
    kind: RefusalKind,
    message: string,
    fields: Record<string, string> = {},
    about: RefusalAbout = {},
  ) {
    super(message);
    this.name = "Refusal";
    this.kind = kind;
    this.fields = fields;
    this.about = about;
  }
}

/** Stops the current action and undoes everything it did. */
export function refuse(kind: RefusalKind, message: string, fields?: Record<string, string>): never {
  throw new Refusal(kind, message, fields);
}
