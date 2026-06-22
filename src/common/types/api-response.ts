// The single definition of the API success envelope. Every 2xx response is
// shaped like this by ResponseInterceptor — controllers/services still return
// raw payloads, so changing this shape is a one-file refactor.

export interface ApiMeta {
  // Reserved for pagination and similar response metadata.
  page?: number;
  pageSize?: number;
  total?: number;
  totalPages?: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message: string;
  meta?: ApiMeta;
}
