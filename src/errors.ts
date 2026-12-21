/**
 * A refused REST call. `message` keeps the 1.0 wording (`<method> failed: <status> <text>`),
 * so code that read it goes on working; `reason` is what the server actually said.
 */
export class GreenApiError extends Error {
  public constructor(
    public readonly method: string,
    public readonly status: number,
    public readonly body: string,
  ) {
    super(`${method} failed: ${status} ${body}`);
    this.name = 'GreenApiError';
  }

  /** The `message` of the server's JSON answer, or the answer itself when it is not JSON. */
  public get reason(): string {
    try {
      const message = (JSON.parse(this.body) as { message?: unknown }).message;
      if (typeof message === 'string') return message;
    } catch {
      // not JSON: a proxy page or plain text
    }

    return this.body;
  }
}
