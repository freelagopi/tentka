import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, FolderTree, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/Skeleton';
import { extractApiErrorMessage } from '@/lib/axios';
import { useToastStore } from '@/stores/useToastStore';
import {
  AdminCategoryItem,
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminCategories,
  updateAdminCategory,
} from './adminApi';
import { adminCategoryFormSchema } from './adminSchemas';

type CategoryFormValues = z.infer<typeof adminCategoryFormSchema>;

export function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.pushToast);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<AdminCategoryItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCategoryItem | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: fetchAdminCategories,
  });

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(adminCategoryFormSchema),
    defaultValues: {
      name: '',
      slug: '',
      description: '',
      iconName: 'Tent',
      displayOrder: 0,
      isActive: true,
    },
  });

  const openCreateModal = () => {
    setEditingCat(null);
    form.reset({
      name: '',
      slug: '',
      description: '',
      iconName: 'Tent',
      displayOrder: (categoriesQuery.data?.length ?? 0) + 1,
      isActive: true,
    });
    setEditorOpen(true);
  };

  const openEditModal = (cat: AdminCategoryItem) => {
    setEditingCat(cat);
    form.reset({
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      iconName: cat.iconName,
      displayOrder: cat.displayOrder,
      isActive: cat.isActive,
    });
    setEditorOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: CategoryFormValues) => {
      if (editingCat) {
        return updateAdminCategory(editingCat._id, values);
      }
      return createAdminCategory(values);
    },
    onSuccess: () => {
      pushToast({
        variant: 'success',
        title: editingCat ? 'Category updated' : 'Category created',
      });
      setEditorOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Category save failed',
        description: extractApiErrorMessage(err),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => deleteAdminCategory(id),
    onSuccess: () => {
      pushToast({ variant: 'success', title: 'Unused category deleted' });
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-categories'] });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Category deletion blocked',
        description: extractApiErrorMessage(err),
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold text-brand-ink">Equipment Category Governance</h2>
          <p className="text-sm text-zinc-600">
            Configure storefront category hierarchy, ordering, and visibility. Changes propagate
            immediately to public discovery and vendor catalogue forms.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" /> New Category
        </Button>
      </div>

      {categoriesQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : categoriesQuery.isError ? (
        <ErrorState
          title="Could not load categories"
          onRetry={() => void categoriesQuery.refetch()}
        />
      ) : categoriesQuery.data && categoriesQuery.data.length === 0 ? (
        <EmptyState
          icon={<FolderTree className="h-6 w-6" />}
          title="No categories configured"
          description="Create your first rental equipment category."
        />
      ) : categoriesQuery.data ? (
        <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface-card">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border-subtle bg-surface-canvas text-xs uppercase text-zinc-500">
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Category &amp; Slug</th>
                <th className="px-4 py-3 font-semibold">Linked SKUs</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {categoriesQuery.data.map((cat) => (
                <tr key={cat._id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-zinc-600">{cat.displayOrder}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-brand-ink">{cat.name}</p>
                    <p className="font-mono text-xs text-zinc-500">{cat.slug}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                    {cat.equipmentCount} SKUs
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={cat.isActive ? 'success' : 'neutral'}>
                      {cat.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => openEditModal(cat)}>
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={cat.equipmentCount > 0}
                        title={
                          cat.equipmentCount > 0
                            ? 'Cannot delete category referenced by equipment; deactivate instead'
                            : 'Delete unused category'
                        }
                        onClick={() => setDeleteTarget(cat)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingCat ? `Edit Category — ${editingCat.name}` : 'Create Equipment Category'}
      >
        <form
          onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
          className="space-y-4"
        >
          <Input
            label="Category Name"
            placeholder="e.g. Floral Mandaps"
            error={form.formState.errors.name?.message}
            {...form.register('name')}
          />
          <Input
            label="URL Slug"
            placeholder="e.g. floral-mandaps"
            error={form.formState.errors.slug?.message}
            {...form.register('slug')}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Icon Name (Lucide)"
              placeholder="Tent"
              error={form.formState.errors.iconName?.message}
              {...form.register('iconName')}
            />
            <Input
              label="Display Order"
              type="number"
              min={0}
              error={form.formState.errors.displayOrder?.message}
              {...form.register('displayOrder')}
            />
          </div>
          <div>
            <label htmlFor="cat-desc" className="mb-1.5 block text-sm font-medium text-brand-ink">
              Description
            </label>
            <textarea
              id="cat-desc"
              rows={2}
              className="w-full rounded-xl border border-border-subtle p-2.5 text-sm"
              {...form.register('description')}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-brand-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-primary"
              {...form.register('isActive')}
            />
            Active in marketplace discovery &amp; vendor dropdowns
          </label>
          <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
            <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={saveMutation.isPending}>
              {editingCat ? 'Save Category' : 'Create Category'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Unused Category?"
        description="Categories referenced by any equipment record cannot be deleted."
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-700">
            Delete <strong>{deleteTarget?.name}</strong> permanently?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              isLoading={deleteMutation.isPending}
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
            >
              Confirm Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
