import { ApiError } from '../utils/apiError.js'

function getErrorResponse(error) {
  if (error?.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'The request body contains invalid JSON.',
    }
  }

  if (error?.type === 'entity.too.large') {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The request body exceeds the allowed size.',
    }
  }

  if (
    error?.name === 'MongooseServerSelectionError' ||
    error?.name === 'MongoNetworkError'
  ) {
    return {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'The service is temporarily unavailable.',
    }
  }

  if (error?.code === 20) {
    return {
      statusCode: 503,
      code: 'DATABASE_TRANSACTIONS_UNAVAILABLE',
      message: 'This operation requires a MongoDB deployment with transaction support.',
    }
  }

  if (error instanceof ApiError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
    }
  }

  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return {
      statusCode: 422,
      code: 'INVALID_RESOURCE',
      message: 'The submitted data is invalid.',
    }
  }

  if (error?.code === 11000) {
    return {
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: 'A record with the supplied details already exists.',
    }
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected error occurred.',
  }
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error)
    return
  }

  const result = getErrorResponse(error)
  if (result.statusCode >= 500) {
    console.error(`[${res.locals.requestId}] Request failed (${error?.name || 'Error'}).`)
  }

  return res.status(result.statusCode).json({
    error: {
      code: result.code,
      message: result.message,
    },
    meta: {
      requestId: res.locals.requestId,
    },
  })
}
