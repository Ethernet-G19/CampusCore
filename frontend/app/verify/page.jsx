'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export default function Verify() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [status, setStatus] = useState('Verifying your magic link...');

    useEffect(() => {
        // Grab the JWT token from the URL
        const token = searchParams.get('token');
        
        if (token) {
            // Store it securely
            localStorage.setItem('campuscore_session', token);
            setStatus('Authentication successful! Redirecting to dashboard...');
            
            // Redirect the user to their dashboard after a short delay
            setTimeout(() => {
                router.push('/dashboard'); 
            }, 2000);
        } else {
            setStatus('Error: Invalid or missing magic link.');
        }
    }, [router, searchParams]);

    return (
        <div className="min-h-screen bg-gray-900 flex flex-col items-center justify-center p-4 font-sans text-center">
            <div className="max-w-md w-full bg-gray-800 rounded-xl p-8 shadow-2xl border border-gray-700">
                <h2 className="text-xl font-bold text-white mb-6">{status}</h2>
                {status.includes('Verifying') && (
                    <div className="animate-spin w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full mx-auto"></div>
                )}
            </div>
        </div>
    );
}