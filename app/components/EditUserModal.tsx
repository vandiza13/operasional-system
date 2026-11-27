'use client';

import { useState } from 'react';
import { Edit2, X } from 'lucide-react';
import ModalPortal from './ModalPortal';

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function EditUserModal({
  user,
  onClose,
  onSubmit
}: {
  user: User;
  onClose: () => void;
  onSubmit: (formData: FormData) => void;
}) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [role, setRole] = useState(user.role);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('id', user.id);
    formData.append('name', name);
    formData.append('email', email);
    formData.append('role', role);
    onSubmit(formData);
  };

  return (
    <ModalPortal onClose={onClose}>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-stone-950/50 flex items-center justify-center z-[100] p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-surface rounded-2xl shadow-[0_20px_50px_rgba(20,20,19,0.16)] border border-line w-full max-w-md max-h-[90dvh] overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-line flex items-center justify-between shrink-0">
            <h3 className="text-base font-bold text-ink flex items-center gap-2.5">
              <span className="w-8 h-8 bg-muted-surface text-ink rounded-lg border border-line flex items-center justify-center">
                <Edit2 className="w-4 h-4" />
              </span>
              Edit Pengguna
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-muted hover:text-ink hover:bg-muted-surface rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Nama Lengkap</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Alamat Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm outline-none transition-colors"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Hak Akses (Role)</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg focus:border-ink focus:ring-2 focus:ring-ink/10 text-ink text-sm font-medium outline-none transition-colors"
              >
                <option value="ADMIN">Admin</option>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="TECHNICIAN">Teknisi</option>
              </select>
            </div>

            <div className="flex gap-2.5 pt-3 border-t border-line">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-4 py-2.5 bg-surface text-ink rounded-lg text-sm font-semibold hover:bg-muted-surface border border-line-strong transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] rounded-lg text-sm font-semibold transition-colors"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
