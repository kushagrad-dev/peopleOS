import { UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

export function signEvent(body: Buffer, timestamp: string, secret: string) {
  return createHmac('sha256', secret).update(timestamp + '.').update(body).digest('hex');
}

export function verifyEvent(body: Buffer | undefined, timestamp: string | undefined, signature: string | undefined, secret: string, now = Date.now()) {
  if (!body || !timestamp || !/^\d{10}$/.test(timestamp) || !signature || !/^[a-f0-9]{64}$/.test(signature)
      || Math.abs(now - Number(timestamp) * 1000) > 300_000) {
    throw new UnauthorizedException('Invalid or expired billing signature');
  }
  const expected = signEvent(body, timestamp, secret);
  if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))) {
    throw new UnauthorizedException('Invalid billing signature');
  }
}
