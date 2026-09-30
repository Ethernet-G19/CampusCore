'use client';
import { useState } from 'react';

export default function Login() {
    const [email, setEmail] = useState('');
    const [status, setStatus] = useState('idle'); // idle, loading, sent

    const handleLogin = (e) => {
        e.preventDefault();
        setStatus('loading');
        
        // Mock API call until Backend Ticket #3 is merged
        setTimeout(() => {
            console.log("Magic link dispatched to:", email);
            setStatus('sent');
        }, 1500);
    };

    return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4 font-sans">
            <div className="max-w-md w-full bg-gray-800 rounded-xl p-8 shadow-2xl border border-gray-700">
                <h1 className="text-3xl font-bold text-white text-center mb-2">CampusCore</h1>
                <p className="text-gray-400 text-center mb-8">Passwordless IAM Portal</p>
                
                {status === 'sent' ? (
                    <div className="bg-green-900/50 border border-green-500 rounded-lg p-4 text-center">
                        <p className="text-green-400 font-medium">Magic link sent!</p>
                        <p className="text-sm text-green-300 mt-1">Check your university email to log in.</p>
                    </div>
                ) : (
                    <form onSubmit={handleLogin} className="space-y-6">
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                University Email Address
                            </label>
                            <input 
                                type="email" 
                                placeholder="e.g., 244221B@uom.lk" 
                                className="w-full px-4 py-3 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                disabled={status === 'loading'}
                            />
                        </div>
                        <button 
                            type="submit" 
                            disabled={status === 'loading'}
                            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white font-bold py-3 px-4 rounded-lg transition duration-200"
                        >
                            {status === 'loading' ? 'Dispatching Link...' : 'Send Magic Link'}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}