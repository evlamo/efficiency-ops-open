/* What the screens need from whatever answers them: the demo engine or a server. */

export interface DemoControls {
  people: readonly { id: string; name: string; role: string }[];
  personId: string;
  // Each of these says whether it worked. Another tab can come in between.
  switchPerson(id: string): Promise<boolean>;
  /** Turns a module on or off as the owner, whoever the visitor is looking as. */
  setModule(id: string, on: boolean): Promise<boolean>;
  reset(): Promise<boolean>;
  /** False when the browser does not let the demo keep changes. */
  saves: boolean;
  /** True when what the visitor changed was made with an older version of the demo, and is gone. */
  startedOver: boolean;
  /** True when the visitor changed something more than a week ago, so its dates are old. */
  isOld: boolean;
}

export interface AccountControls {
  signOut(): Promise<void>;
  /** An address the person can use once to choose a password. */
  inviteLink(personId: string): Promise<string>;
}

export interface Client {
  /**
   * "shownTo" is the person the screen was drawn for. It is only compared with who is signed in, so
   * a form is never saved as someone else.
   */
  run(
    moduleId: string,
    name: string,
    input: unknown,
    receiptKey?: string,
    shownTo?: string,
    shownCurrency?: string,
  ): Promise<unknown>;
  /**
   * For a page that stays open: the same question, but nobody asked it, so it does not keep anyone
   * signed in. Left out where nothing changes without the page knowing, such as in the demo.
   */
  readByItself?(moduleId: string, name: string, input: unknown): Promise<unknown>;
  /**
   * Tells when someone else may have changed something, such as in another tab. "atOnce" means that
   * the screen has to follow now, because this person changed who is looking or was signed out.
   */
  onOutsideChange(listener: (atOnce?: boolean) => void): () => void;
  demo?: DemoControls;
  account?: AccountControls;
}

/** The server did not answer. Whatever the person typed is still on screen. */
export class Unreachable extends Error {
  constructor() {
    super("Cannot reach the server. What you typed is still here. Try again in a moment.");
    this.name = "Unreachable";
  }
}
