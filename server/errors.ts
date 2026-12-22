// The one error type raised on purpose. The HTTP handler and the MCP wrapper
// each turn it into their own kind of response; nothing else does.
export class AppError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
