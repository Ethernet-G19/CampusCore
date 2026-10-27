import { NextRequest } from 'next/server';
import { refreshSession } from '@/lib/refresh';

export async function POST(request: NextRequest) { return refreshSession(request); }
