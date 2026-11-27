'use client';

import { useState } from 'react';
import { Edit2, X } from 'lucide-react';
import ModalPortal from './ModalPortal';

interface Technician {
  id: string;
  name: string;
  email: string;
  nik: string | null;
  phone: string | null;
  position: string | null;
}

export default function EditTechnicianModal({
  technician,
  onClose,
  onSave
}: {
  technician: Technician;
  onClose: () => void;
  onSave: (formData: FormData) => void;
}) {
  const [formData, setFormData] = useState({
    name: technician.name,
    email: technician.email,
    nik: technician.nik || '',
    phone: technician.phone || '',
    position: technician.position || ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = new FormData();
    data.append('id', technician.id);
    data.append('name', formData.name);
    data.append('email', formData.email);
    data.append('nik', formData.nik);
    data.append('phone', formData.phone);
    data.append('position', formData.position);
    onSave(data);
    onClose();
  };

  return (
    <ModalPortal onClose={onClose}>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-stone-950/50 z-[100] flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-surface rounded-2xl border border-line shadow-[0_20px_50px_rgba(20,20,19,0.16)] max-w-md w-full max-h-[90dvh] overflow-y-auto"
        >
          <div className="px-6 py-4 border-b border-line flex items-center justify-between">
            <h3 className="text-base font-bold text-ink flex items-center gap-2.5">
              <span className="w-8 h-8 bg-muted-surface text-ink rounded-lg border border-line flex items-center justify-center">
                <Edit2 className="w-4 h-4" />
              </span>
              Edit Teknisi
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-muted hover:text-ink hover:bg-muted-surface rounded-lg transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Nama Lengkap</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">NIK</label>
              <input
                type="text"
                inputMode="numeric"
                value={formData.nik}
                onChange={(e) => setFormData({ ...formData, nik: e.target.value.replace(/[^0-9]/g, '') })}
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">No. HP / WhatsApp</label>
              <input
                type="tel"
                inputMode="numeric"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value.replace(/[^0-9]/g, '') })}
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm tabular-nums outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-body">Jabatan</label>
              <input
                type="text"
                value={formData.position}
                onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10"
              />
            </div>

            <div className="flex gap-2.5 pt-3 border-t border-line">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-surface text-ink hover:bg-muted-surface border border-line-strong transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold bg-[#141413] hover:bg-[#2A2A27] text-white dark:bg-[#F3F3EE] dark:hover:bg-[#E2E2DA] dark:text-[#141413] transition-colors"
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
