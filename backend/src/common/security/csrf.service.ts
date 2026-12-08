import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

@Injectable()
export class CsrfService {
  constructor(private readonly config: ConfigService) {}
  issue(): string {
    const nonce = randomBytes(32).toString('base64url');
    return `${nonce}.${this.sign(nonce)}`;
  }
  verify(value: string): boolean {
    const [nonce, signature, ...extra] = value.split('.');
    if (!nonce || !signature || extra.length) return false;
    const expected = Buffer.from(this.sign(nonce));
    const actual = Buffer.from(signature);
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  }
  private sign(nonce: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('CSRF_SECRET'))
      .update(nonce)
      .digest('base64url');
  }
}
