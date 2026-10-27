import { NextResponse } from 'next/server';

export async function POST() {
  const response = NextResponse.json({ success: true });
  
  // Securely delete both session and refresh cookies
  response.cookies.delete('campuscore_token');
  response.cookies.delete('campuscore_refresh');

  return response;
}