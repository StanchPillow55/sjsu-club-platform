import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAppUser } from '@/lib/useAppUser';
import { usePermissions } from '@/lib/usePermissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import EventForm from '@/components/events/EventForm';
import { CalendarDays, MapPin, Plus, Pencil, Trash2, Loader2, ArrowLeft } from 'lucide-react';

function PendingNotice() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-heading">Pending membership approval</h1>
      <p className="text-muted-foreground max-w-sm">
        Events are visible to active members only. You'll get access once a club administrator approves your account.
      </p>
      <Button asChild variant="outline"><Link to="/"><ArrowLeft className="w-4 h-4 mr-2" />Back to home</Link></Button>
    </div>
  );
}

function fmt(iso) {
  return iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

export default function Events() {
  const { appUser, loading } = useAppUser();
  const perms = usePermissions();
  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoadingEvents(true);
    const { data, error: loadError } = await supabase
      .from('events')
      .select('id, title, description, location, starts_at, ends_at, semester, year, is_published')
      .order('starts_at', { ascending: false });
    if (loadError) setError(`Could not load events: ${loadError.message}`);
    setEvents(data ?? []);
    setLoadingEvents(false);
  };

  useEffect(() => {
    if (loading) return;
    if (!appUser || appUser.is_pending || appUser.is_rejected) {
      setEvents([]);
      setLoadingEvents(false);
      return;
    }
    load();
  }, [appUser, loading]);

  const openCreate = () => { setError(''); setEditing(null); setDialogOpen(true); };
  const openEdit = (ev) => { setError(''); setEditing(ev); setDialogOpen(true); };

  const handleSubmit = async (values) => {
    setSubmitting(true);
    setError('');
    // .select() returns the changed rows: RLS hides a refused update as zero rows, not an error.
    const { data, error: saveError } = editing
      ? await supabase.from('events').update(values).eq('id', editing.id).select('id')
      : await supabase.from('events').insert({ ...values, created_by: appUser?.id ?? null }).select('id');
    setSubmitting(false);
    if (saveError || !data?.length) {
      setError(saveError?.message ?? 'Nothing was saved. You may not have permission to edit this event.');
      return;
    }
    setDialogOpen(false);
    setEditing(null);
    load();
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this event? Attendance records for it will also be removed.')) return;
    setError('');
    const { data, error: deleteError } = await supabase.from('events').delete().eq('id', id).select('id');
    if (deleteError || !data?.length) {
      setError(deleteError?.message ?? 'Nothing was deleted. You may not have permission to delete this event.');
      return;
    }
    load();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (appUser?.is_pending || appUser?.is_rejected) return <PendingNotice />;

  return (
    <div className="min-h-screen px-4 py-8 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon"><Link to="/"><ArrowLeft className="w-5 h-5" /></Link></Button>
          <h1 className="text-2xl font-heading flex items-center gap-2"><CalendarDays className="w-6 h-6" />Events</h1>
        </div>
        {perms.events && (
          <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) { setEditing(null); setError(''); } }}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}><Plus className="w-4 h-4 mr-2" />New event</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editing ? 'Edit event' : 'Create event'}</DialogTitle>
              </DialogHeader>
              {error && <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}
              <EventForm
                initial={editing}
                submitting={submitting}
                onSubmit={handleSubmit}
                onCancel={() => { setDialogOpen(false); setEditing(null); setError(''); }}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      {!dialogOpen && error && <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}

      {loadingEvents ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : events.length === 0 ? (
        <p className="text-center text-muted-foreground py-20">No events yet.</p>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => (
            <div key={ev.id} className="rounded-xl border border-border bg-card p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-heading truncate">{ev.title}</h2>
                    {ev.is_published
                      ? <Badge>Published</Badge>
                      : <Badge variant="outline">Draft</Badge>}
                    <Badge variant="secondary" className="capitalize">{ev.semester} {ev.year}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
                    <CalendarDays className="w-4 h-4" />{fmt(ev.starts_at)} — {fmt(ev.ends_at)}
                  </p>
                  {ev.location && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
                      <MapPin className="w-4 h-4" />{ev.location}
                    </p>
                  )}
                  {ev.description && <p className="text-sm mt-2 whitespace-pre-wrap">{ev.description}</p>}
                </div>
                {perms.events && (
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="icon" onClick={() => openEdit(ev)}><Pencil className="w-4 h-4" /></Button>
                    <Button variant="outline" size="icon" onClick={() => handleDelete(ev.id)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}