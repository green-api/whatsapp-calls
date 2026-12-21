import { GreenApiError } from '@green-api/whatsapp-calls';

const VIDEO_NOT_IN_TARIFF = 'video calls are not included in the instance tariff';

/** What to tell the user: the server's own reason, with the tariff refusal spelled out. */
export function describeError(error: unknown): string {
  if (error instanceof GreenApiError) {
    if (error.reason === VIDEO_NOT_IN_TARIFF) return 'Video is not included in the instance tariff';
    return error.reason || error.message;
  }
  if (error instanceof Error && error.message === VIDEO_NOT_IN_TARIFF) {
    return 'Video is not included in the instance tariff';
  }
  return error instanceof Error ? error.message : String(error);
}
