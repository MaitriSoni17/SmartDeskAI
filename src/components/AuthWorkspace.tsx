import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import {
  DEMO_PERSONAS,
  type DemoPersona,
  type UserDepartment,
  type UserProfile,
} from '../models/types';
import {
  enterDemoPersona,
  signInWithEmail,
  signUpAdministrator,
} from '../services/authService';

interface AuthWorkspaceProps {
  onAuthenticated: (user: UserProfile) => void;
}

const DEPARTMENTS: UserDepartment[] = ['Engineering', 'Finance', 'Operations', 'IT', 'HR', 'Administration'];

export const AuthWorkspace: React.FC<AuthWorkspaceProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState<UserDepartment>('Administration');
  const [jobTitle, setJobTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [personaLoading, setPersonaLoading] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAuthError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Authentication failed.';
    setErrorMsg(msg);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const profile =
        mode === 'signin'
          ? await signInWithEmail(email, password)
          : await signUpAdministrator({
              email,
              password,
              displayName,
              department,
              jobTitle,
            });
      onAuthenticated(profile);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoQuickEnter = async (persona: DemoPersona) => {
    setErrorMsg(null);
    setPersonaLoading(persona.key);
    try {
      const profile = await enterDemoPersona(persona);
      onAuthenticated(profile);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setPersonaLoading(null);
    }
  };

  const handleFillCredentials = (persona: DemoPersona) => {
    setMode('signin');
    setEmail(persona.email);
    setPassword(persona.password);
    setErrorMsg(null);
  };

  return (
    <div className="smartdesk-webpart min-h-screen bg-slate-50 flex flex-col">
      {/* Top Tenant Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#0F6CBD] text-white flex items-center justify-center font-display font-bold text-sm tracking-tight shrink-0">
              SD
            </div>
            <div>
              <h1 className="text-base font-semibold text-slate-900 leading-tight">SmartDesk AI</h1>
              <p className="text-xs text-slate-500">
                Enterprise Employee Support · SharePoint &amp; Fluent Workspace
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span>IT</span>
            <span aria-hidden="true">·</span>
            <span>HR</span>
            <span aria-hidden="true">·</span>
            <span>Administration</span>
          </div>
        </div>
      </header>

      {/* Split-Screen Workspace */}
      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Card: Sign In & Sign Up */}
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'signin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    mode === 'signup'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <h2 className="text-xl font-semibold text-slate-900 text-balance">
                {mode === 'signin' ? 'Sign in to your support desk' : 'Create administrator account'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                {mode === 'signin'
                  ? 'Access tickets, published Knowledge Base guides, and KB-grounded AI help.'
                  : 'New accounts are created as Administrator so you can provision End Employee, Support Admin, and Support Team Member accounts.'}
              </p>

              {errorMsg && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  <p>{errorMsg}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {mode === 'signup' && (
                  <>
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Jordan Lee"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="auth-dept" className="block text-xs font-medium text-slate-700 mb-1">
                          Department
                        </label>
                        <select
                          id="auth-dept"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value as UserDepartment)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                        >
                          {DEPARTMENTS.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="auth-title" className="block text-xs font-medium text-slate-700 mb-1">
                          Job Title
                        </label>
                        <input
                          id="auth-title"
                          type="text"
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="e.g. Product Analyst"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Work Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0F6CBD]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#0F6CBD] hover:bg-[#0c5aa0] rounded-md transition-colors disabled:opacity-60"
                >
                  {mode === 'signin' ? (
                    <>
                      <KeyRound className="w-4 h-4" />
                      {loading ? 'Signing In...' : 'Sign In'}
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      {loading ? 'Creating Account...' : 'Create Administrator Account'}
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="mt-6 pt-5 border-t border-slate-200">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-[#0F6CBD] shrink-0" />
                <span>Only Administrators can create End Employee, Support Admin, and Support Team Member accounts.</span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
