import { NextRequest } from 'next/server';
import { proxyBooking } from '@/lib/booking-proxy';
export const dynamic = 'force-dynamic';
export function GET(request: NextRequest) { return proxyBooking(request, 'catalogue'); }
export function POST(request: NextRequest) { return proxyBooking(request, 'createFacility'); }
