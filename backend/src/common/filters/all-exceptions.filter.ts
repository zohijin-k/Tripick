import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

interface MappedError {
  status: number;
  message: string;
}

/** Prisma 오류 코드를 HTTP 상태와 사용자용 한국어 메시지로 바꾼다. 모르는 코드는 null. */
export function mapPrismaErrorCode(code: string): MappedError | null {
  switch (code) {
    case 'P2002':
      return { status: HttpStatus.CONFLICT, message: '이미 존재하는 데이터입니다. 다른 값으로 다시 시도해 주세요.' };
    case 'P2025':
      return { status: HttpStatus.NOT_FOUND, message: '요청한 데이터를 찾을 수 없습니다.' };
    case 'P2003':
      return { status: HttpStatus.CONFLICT, message: '연결된 데이터가 변경되어 요청을 처리할 수 없습니다. 새로고침 후 다시 시도해 주세요.' };
    default:
      return null;
  }
}

const INTERNAL_ERROR_MESSAGE = '서버에서 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';

/**
 * 모든 예외의 응답 형식을 { statusCode, message, error? }로 통일한다.
 * HttpException은 그대로 전달하고, Prisma 오류는 의미 있는 상태 코드로 바꾸며,
 * 그 밖의 오류는 스택·내부 메시지를 응답에 노출하지 않고 서버 로그에만 남긴다.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      headersSent?: boolean;
      status: (code: number) => { json: (body: unknown) => void };
    }>();
    const request = ctx.getRequest<{ method?: string; url?: string }>();
    if (response.headersSent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      response.status(status).json(
        typeof body === 'string' ? { statusCode: status, message: body } : { statusCode: status, ...body },
      );
      return;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = mapPrismaErrorCode(exception.code);
      if (mapped) {
        this.logger.warn(`${request.method} ${request.url} → Prisma ${exception.code}`);
        response.status(mapped.status).json({ statusCode: mapped.status, message: mapped.message });
        return;
      }
    }

    const error = exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(`${request.method} ${request.url} → ${error.message}`, error.stack);
    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: INTERNAL_ERROR_MESSAGE });
  }
}
