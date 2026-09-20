import React, { useState, useEffect } from 'react';
import { Navigate, Link } from 'react-router-dom';
import { useAuth } from '@/lib/authAdapter';
import { useAppUser } from '@/lib/useAppUser';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Loader2, ShieldCheck, CalendarDays, FolderKanban } from 'lucide-react';

export default function Home() {
  const { user, logout } = useAuth();
  const { appUser, loading } = useAppUser();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!appUser || appUser.is_pending || appUser.is_rejected) { setIsAdmin(false); return; }
    supabase.rpc('can_approve_membership').then(({ data }) => setIsAdmin(!!data));
  }, [appUser]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Authenticated but no membership record yet → complete profile.
  if (!appUser) return <Navigate to="/complete-profile" replace />;

  if (appUser.is_pending) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-heading">Pending membership approval</h1>
        <p className="text-muted-foreground max-w-sm">
          Your account is awaiting approval from a club administrator. You'll be able to access the platform once approved.
        </p>
        <Button variant="outline" onClick={() => logout()}>Log out</Button>
      </div>
    );
  }

  if (appUser.is_rejected) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-heading">Membership not approved</h1>
        <p className="text-muted-foreground max-w-sm">
          Your membership request was not approved. Contact a club administrator if you believe this is an error.
        </p>
        <Button variant="outline" onClick={() => logout()}>Log out</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4">
      <h1 className="text-2xl font-heading">SJSU Club Platform</h1>
      <p className="text-muted-foreground">Signed in as {user?.email}</p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild><Link to="/events"><CalendarDays className="w-4 h-4 mr-2" />Events</Link></Button>
        <Button asChild><Link to="/projects"><FolderKanban className="w-4 h-4 mr-2" />Projects</Link></Button>
        {isAdmin && (
          <Button asChild variant="secondary"><Link to="/admin/members"><ShieldCheck className="w-4 h-4 mr-2" />Membership approvals</Link></Button>
        )}
        <Button variant="outline" onClick={() => logout()}>Log out</Button>
      </div>
    </div>
  );
}