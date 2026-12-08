import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const responseObject =
      typeof exceptionResponse === 'object' && exceptionResponse !== null
        ? (exceptionResponse as {
            message?: string | string[];
            code?: string;
            fieldErrors?: Record<string, string[]>;
          })
        : undefined;
    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : responseObject?.message
          ? responseObject.message
          : status >= 500
            ? 'Internal server error'
            : 'Request failed';

    response.status(status).json({
      statusCode: status,
      code:
        responseObject?.code ??
        (status >= 500 ? 'INTERNAL_ERROR' : `HTTP_${status}`),
      message,
      ...(responseObject?.fieldErrors
        ? { fieldErrors: responseObject.fieldErrors }
        : {}),
    });
  }
}
