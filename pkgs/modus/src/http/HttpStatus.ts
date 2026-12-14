/**
 * HTTP status code constants (`HttpStatus.NotFound` is `404`) and tagged errors for non-2xx
 * responses. {@link fromResponse} maps a response to the error for its status, so callers can
 * match on `_tag` instead of comparing numbers. Every error is a better-result tagged error, so
 * `err.match({ ... })` is exhaustive and fully typed. Use `matchErrorPartial` (from `modus-ts`) to handle a few
 * statuses and pass the rest through.
 *
 * @example
 * ```ts
 * import { HttpStatus } from "modus-ts";
 *
 * res.status === HttpStatus.NotFound;
 * const err = HttpStatus.fromResponse(new Response(null, { status: 404 }));
 * err._tag; // "HttpStatus.NotFoundError"
 *
 * // Handle some statuses, pass the rest through:
 * const handled = matchErrorPartial(err, {
 *   "HttpStatus.NotFoundError": () => "missing",
 *   "HttpStatus.TooManyRequestsError": e => e.response.headers.get("retry-after"),
 * });
 * ```
 *
 * @module
 */
import { TaggedError } from "../internal/result.ts";

/** HTTP 100. @category constants */
export const Continue = 100;

/** HTTP 101. @category constants */
export const SwitchingProtocols = 101;

/** HTTP 103. @category constants */
export const EarlyHints = 103;

/** HTTP 200. @category constants */
export const OK = 200;

/** HTTP 201. @category constants */
export const Created = 201;

/** HTTP 202. @category constants */
export const Accepted = 202;

/** HTTP 204. @category constants */
export const NoContent = 204;

/** HTTP 206. @category constants */
export const PartialContent = 206;

/** HTTP 301. @category constants */
export const MovedPermanently = 301;

/** HTTP 302. @category constants */
export const Found = 302;

/** HTTP 303. @category constants */
export const SeeOther = 303;

/** HTTP 304. @category constants */
export const NotModified = 304;

/** HTTP 307. @category constants */
export const TemporaryRedirect = 307;

/** HTTP 308. @category constants */
export const PermanentRedirect = 308;

/** HTTP 400. @category constants */
export const BadRequest = 400;

/** HTTP 401. @category constants */
export const Unauthorized = 401;

/** HTTP 403. @category constants */
export const Forbidden = 403;

/** HTTP 404. @category constants */
export const NotFound = 404;

/** HTTP 405. @category constants */
export const MethodNotAllowed = 405;

/** HTTP 406. @category constants */
export const NotAcceptable = 406;

/** HTTP 408. @category constants */
export const RequestTimeout = 408;

/** HTTP 409. @category constants */
export const Conflict = 409;

/** HTTP 410. @category constants */
export const Gone = 410;

/** HTTP 412. @category constants */
export const PreconditionFailed = 412;

/** HTTP 413. @category constants */
export const ContentTooLarge = 413;

/** HTTP 415. @category constants */
export const UnsupportedMediaType = 415;

/** HTTP 422. @category constants */
export const UnprocessableContent = 422;

/** HTTP 429. @category constants */
export const TooManyRequests = 429;

/** HTTP 500. @category constants */
export const InternalServerError = 500;

/** HTTP 501. @category constants */
export const NotImplemented = 501;

/** HTTP 502. @category constants */
export const BadGateway = 502;

/** HTTP 503. @category constants */
export const ServiceUnavailable = 503;

/** HTTP 504. @category constants */
export const GatewayTimeout = 504;

// Errors

/**
 * The server rejected the request as malformed (400).
 *
 * @category errors
 */
export class BadRequestError extends TaggedError("HttpStatus.BadRequestError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 400. */
  readonly status = 400;
}

/**
 * Authentication is missing or invalid (401).
 *
 * @category errors
 */
export class UnauthorizedError extends TaggedError("HttpStatus.UnauthorizedError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 401. */
  readonly status = 401;
}

/**
 * The caller is authenticated but not allowed (403).
 *
 * @category errors
 */
export class ForbiddenError extends TaggedError("HttpStatus.ForbiddenError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 403. */
  readonly status = 403;
}

/**
 * The resource does not exist (404).
 *
 * @category errors
 */
export class NotFoundError extends TaggedError("HttpStatus.NotFoundError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 404. */
  readonly status = 404;
}

/**
 * The request conflicts with the current state of the resource (409).
 *
 * @category errors
 */
export class ConflictError extends TaggedError("HttpStatus.ConflictError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 409. */
  readonly status = 409;
}

/**
 * The request was well-formed but semantically invalid (422).
 *
 * @category errors
 */
export class UnprocessableContentError extends TaggedError("HttpStatus.UnprocessableContentError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 422. */
  readonly status = 422;
}

/**
 * The caller is rate limited (429). Check `response.headers.get("retry-after")`.
 *
 * @category errors
 */
export class TooManyRequestsError extends TaggedError("HttpStatus.TooManyRequestsError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 429. */
  readonly status = 429;
}

/**
 * An upstream server returned an invalid response (502). Usually safe to retry.
 *
 * @category errors
 */
export class BadGatewayError extends TaggedError("HttpStatus.BadGatewayError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 502. */
  readonly status = 502;
}

/**
 * The server is overloaded or down for maintenance (503). Check `retry-after`; usually safe to retry.
 *
 * @category errors
 */
export class ServiceUnavailableError extends TaggedError("HttpStatus.ServiceUnavailableError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 503. */
  readonly status = 503;
}

/**
 * An upstream server did not answer in time (504). Usually safe to retry.
 *
 * @category errors
 */
export class GatewayTimeoutError extends TaggedError("HttpStatus.GatewayTimeoutError")<{
  /** The unread response. */
  response: Response;
  message: string;
}> {
  /** The status code, 504. */
  readonly status = 504;
}

/**
 * Any other non-2xx response: unmapped 4xx, 3xx, 5xx, and so on. Read the code from
 * `response.status`.
 *
 * @category errors
 */
export class StatusError extends TaggedError("HttpClient.StatusError")<{
  /** The unread response. Read it with `HttpBody` helpers if needed. */
  response: Response;
  message: string;
}> {
  /** The status code of the response. */
  get status(): number { return this.response.status; }
}

/**
 * Every error {@link fromResponse} can produce.
 *
 * @category errors
 */
export type ResponseError =
  | BadRequestError | UnauthorizedError | ForbiddenError | NotFoundError
  | ConflictError | UnprocessableContentError | TooManyRequestsError
  | BadGatewayError | ServiceUnavailableError | GatewayTimeoutError | StatusError;

/**
 * The tagged error for a response's status: a specific class for 400, 401, 403, 404, 409, 422,
 * 429, 502, 503 and 504, otherwise {@link StatusError}. The response is kept unread. This does not check
 * whether the status is an error: use `HttpClient.checkStatus` for that.
 *
 * @param response - The response to describe.
 * @returns The error carrying that response.
 * @example
 * ```ts
 * const err = HttpStatus.fromResponse(new Response(null, { status: 429 }));
 * if (err._tag === "HttpStatus.TooManyRequestsError") err.response.headers.get("retry-after");
 * ```
 * @category errors
 */
export function fromResponse(response: Response): ResponseError {
  const message = `HTTP ${response.status}`;
  switch (response.status) {
    case BadRequest: return new BadRequestError({ response, message });
    case Unauthorized: return new UnauthorizedError({ response, message });
    case Forbidden: return new ForbiddenError({ response, message });
    case NotFound: return new NotFoundError({ response, message });
    case Conflict: return new ConflictError({ response, message });
    case UnprocessableContent: return new UnprocessableContentError({ response, message });
    case TooManyRequests: return new TooManyRequestsError({ response, message });
    case BadGateway: return new BadGatewayError({ response, message });
    case ServiceUnavailable: return new ServiceUnavailableError({ response, message });
    case GatewayTimeout: return new GatewayTimeoutError({ response, message });
    default: return new StatusError({ response, message });
  }
}
