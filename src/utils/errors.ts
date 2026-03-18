export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly code: string = 'INTERNAL_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class DenizliApiError extends AppError {
  constructor(
    message: string,
    public readonly endpoint: string,
    public readonly cause?: unknown,
  ) {
    super(message, 502, 'DENIZLI_API_ERROR');
    this.name = 'DenizliApiError';
  }
}

export class DataNotReadyError extends AppError {
  constructor() {
    super('Transit data not yet loaded. Please try again shortly.', 503, 'DATA_NOT_READY');
    this.name = 'DataNotReadyError';
  }
}

export class RouteNotFoundError extends AppError {
  constructor(message = 'No route found between the given locations.') {
    super(message, 404, 'ROUTE_NOT_FOUND');
    this.name = 'RouteNotFoundError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}
