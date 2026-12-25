import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAppUser } from '@/lib/useAppUser';
import { usePermissions } from '@/lib/usePermissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Image } from '@/components/ui/image';
import ProjectForm from '@/components/projects/ProjectForm';
import { FolderKanban, Plus, Pencil, Trash2, Loader2, ArrowLeft } from 'lucide-react';

function PendingNotice() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-heading">Pending membership approval</h1>
      <p className="text-muted-foreground max-w-sm">
        Projects are visible to active members only. You'll get access once a club administrator approves your account.
      </p>
      <Button asChild variant="outline"><Link to="/"><ArrowLeft className="w-4 h-4 mr-2" />Back to home</Link></Button>
    </div>
  );
}

export default function Projects() {
  const { appUser, loading } = useAppUser();
  const perms = usePermissions();
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoadingProjects(true);
    const { data, error: loadError } = await supabase
      .from('projects')
      .select('id, name, description, image_path, status, semester, year, is_published')
      .order('updated_at', { ascending: false });
    if (loadError) setError(`Could not load projects: ${loadError.message}`);
    setProjects(data ?? []);
    setLoadingProjects(false);
  };

  useEffect(() => {
    if (loading) return;
    if (!appUser || appUser.is_pending || appUser.is_rejected) {
      setProjects([]);
      setLoadingProjects(false);
      return;
    }
    load();
  }, [appUser, loading]);

  const openCreate = () => { setError(''); setEditing(null); setDialogOpen(true); };
  const openEdit = (p) => { setError(''); setEditing(p); setDialogOpen(true); };

  const handleSubmit = async (values) => {
    setSubmitting(true);
    setError('');
    // .select() returns the changed rows: RLS hides a refused update as zero rows, not an error.
    const { data, error: saveError } = editing
      ? await supabase.from('projects').update(values).eq('id', editing.id).select('id')
      : await supabase.from('projects').insert({ ...values, created_by: appUser?.id ?? null }).select('id');
    setSubmitting(false);
    if (saveError || !data?.length) {
      setError(saveError?.message ?? 'Nothing was saved. You may not have permission to edit this project.');
      return;
    }
    setDialogOpen(false);
    setEditing(null);
    load();
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this project? Roster assignments will also be removed.')) return;
    setError('');
    const { data, error: deleteError } = await supabase.from('projects').delete().eq('id', id).select('id');
    if (deleteError || !data?.length) {
      setError(deleteError?.message ?? 'Nothing was deleted. You may not have permission to delete this project.');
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
          <h1 className="text-2xl font-heading flex items-center gap-2"><FolderKanban className="w-6 h-6" />Projects</h1>
        </div>
        {perms.projects && (
          <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o) { setEditing(null); setError(''); } }}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}><Plus className="w-4 h-4 mr-2" />New project</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editing ? 'Edit project' : 'Create project'}</DialogTitle>
              </DialogHeader>
              {error && <div role="alert" className="mb-4 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">{error}</div>}
              <ProjectForm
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

      {loadingProjects ? (
        <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : projects.length === 0 ? (
        <p className="text-center text-muted-foreground py-20">No projects yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <div key={p.id} className="rounded-xl border border-border bg-card overflow-hidden flex flex-col">
              {p.image_path && (
                <div className="h-40 w-full bg-muted">
                  <Image src={p.image_path} alt={p.name} fittingType="fill" className="h-40 w-full" />
                </div>
              )}
              <div className="p-5 flex flex-col flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-heading truncate">{p.name}</h2>
                  {p.is_published
                    ? <Badge>Published</Badge>
                    : <Badge variant="outline">Draft</Badge>}
                  <Badge variant="secondary" className="capitalize">{p.status}</Badge>
                  <Badge variant="secondary" className="capitalize">{p.semester} {p.year}</Badge>
                </div>
                {p.description && <p className="text-sm text-muted-foreground mt-2 whitespace-pre-wrap line-clamp-3">{p.description}</p>}
                {perms.projects && (
                  <div className="flex gap-2 mt-4 pt-2 border-t border-border">
                    <Button variant="outline" size="sm" onClick={() => openEdit(p)}><Pencil className="w-4 h-4 mr-1.5" />Edit</Button>
                    <Button variant="outline" size="sm" onClick={() => handleDelete(p.id)}><Trash2 className="w-4 h-4 mr-1.5" />Delete</Button>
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