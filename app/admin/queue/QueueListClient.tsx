'use client';

import { useState, useMemo, useEffect } from 'react';
import toast from 'react-hot-toast';
import { payoutTechnician } from '@/app/actions/admin';
import QueueEvidenceViewer from './QueueEvidenceViewer';
import ConfirmModal from '@/app/components/ConfirmModal';
import { ChevronDown, Car, Banknote, AlertTriangle, CheckCircle2, Search, X, Loader2 } from 'lucide-react';

const formatRupiah = (angka: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(angka);
const formatDate = (date: Date | string) =>
  new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(date));

// --- KOMPONEN BARIS DESKTOP ---
function QueueRowDesktop({ item, index, currentBalance }: { item: any, index: number, currentBalance: number }) {
  const [selectedIds, setSelectedIds] = useState<string[]>(item.expenses.map((e: any) => e.id));
  const [isLoading, setIsLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');

  // Sinkronkan ulang checkbox saat daftar bon berubah (misal setelah pencairan sebagian)
  const expenseIdsKey = item.expenses.map((e: any) => e.id).join(',');
  useEffect(() => {
    const currentIds = item.expenses.map((e: any) => e.id);
    const currentIdSet = new Set(currentIds);
    setSelectedIds(prev => {
      const validPrev = prev.filter(id => currentIdSet.has(id));
      return validPrev.length > 0 ? validPrev : currentIds;
    });
  }, [expenseIdsKey]);

  const handleToggle = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleToggleAll = () => {
    if (selectedIds.length === item.expenses.length) setSelectedIds([]);
    else setSelectedIds(item.expenses.map((e: any) => e.id));
  };

  const totalSelectedAmount = item.expenses
    .filter((e: any) => selectedIds.includes(e.id))
    .reduce((sum: number, e: any) => sum + Number(e.amount), 0);

  const isBalanceSufficient = currentBalance >= totalSelectedAmount;
  const isDisabled = selectedIds.length === 0 || !isBalanceSufficient;

  const executePayout = async () => {
    if (selectedIds.length === 0) return;

    setIsLoading(true);
    const formData = new FormData();
    formData.append('technicianId', item.technicianId);
    formData.append('expenseIds', JSON.stringify(selectedIds));
    if (paymentRef.trim()) {
      formData.append('paymentReference', paymentRef.trim());
    }

    const loadingToast = toast.loading('Memproses pencairan dana...');

    try {
      const res = await payoutTechnician(formData);
      toast.dismiss(loadingToast);
      if (res.success) {
        toast.success(res.message);
        setConfirmOpen(false);
        setPaymentRef('');
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.dismiss(loadingToast);
      toast.error('Terjadi kesalahan sistem.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <tr className="hover:bg-subtle transition-colors align-top">
      <td className="p-4 pl-6">
        <div className="w-8 h-8 bg-muted-surface border border-line rounded-lg flex items-center justify-center font-bold text-sm text-body tabular-nums">
          {index + 1}
        </div>
      </td>
      <td className="p-4">
        <p className="font-bold text-ink text-sm">{item.technicianName}</p>
        <p className="text-xs text-muted mt-0.5 tabular-nums">NIK: {item.technicianNik}</p>
        <p className="text-xs text-body mt-1.5">
          Antrean <span className="text-blue-700 dark:text-blue-400 font-semibold tabular-nums">{item.expenses.length} Bon</span>
        </p>
      </td>
      <td className="p-4 min-w-[340px] whitespace-normal">
        <details className="group">
          <summary className="text-ink hover:bg-muted-surface font-semibold text-xs bg-subtle border border-line-strong px-3 py-2 rounded-lg w-max transition-colors outline-none list-none flex items-center gap-2 cursor-pointer">
            Pilih & Lihat Rincian
            <ChevronDown className="w-3.5 h-3.5 text-muted group-open:rotate-180 transition-transform" />
          </summary>
          <div className="mt-2.5 bg-subtle p-3.5 rounded-lg border border-line">
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-line">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={selectedIds.length === item.expenses.length}
                  onChange={handleToggleAll}
                  className="w-4 h-4 rounded accent-ink cursor-pointer"
                />
                Pilih Semua ({item.expenses.length})
              </label>
              <span className="text-[11px] font-semibold text-ink bg-surface px-2 py-0.5 rounded border border-line tabular-nums">
                {selectedIds.length} Terpilih
              </span>
            </div>
            <ul className="space-y-3 text-xs text-body">
              {item.expenses.map((e: any) => (
                <li key={e.id} className="flex justify-between items-center gap-3 border-b border-line pb-3 last:border-0 last:pb-0">
                  <label className="flex items-start gap-2.5 w-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(e.id)}
                      onChange={() => handleToggle(e.id)}
                      className="mt-0.5 w-4 h-4 rounded accent-ink cursor-pointer flex-shrink-0"
                    />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="font-medium text-ink line-clamp-2" title={e.description}>
                        {e.description || 'Tanpa Keterangan'}
                      </span>
                      {e.vehiclePlate && (
                        <span className="text-[11px] font-semibold text-body mt-0.5 flex items-center gap-1 tabular-nums">
                          <Car className="w-3 h-3 text-muted" /> {e.vehiclePlate}
                        </span>
                      )}
                      <div className="flex items-center gap-2 mt-1.5" onClick={(ev) => ev.preventDefault()}>
                        <span className="text-[11px] text-muted tabular-nums">{formatDate(e.expenseDate)}</span>
                        <QueueEvidenceViewer attachments={e.attachments} />
                      </div>
                    </div>
                    <span className="font-semibold text-ink bg-surface px-2 py-1 rounded border border-line whitespace-nowrap tabular-nums">
                      {formatRupiah(Number(e.amount))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </td>
      <td className="p-4">
        <p className={`text-lg font-bold tracking-tight tabular-nums ${selectedIds.length > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-faint'}`}>
          {formatRupiah(totalSelectedAmount)}
        </p>
        <p className="text-xs text-muted mt-0.5 tabular-nums">{selectedIds.length} bon dicairkan</p>
      </td>
      <td className="p-4 pr-6">
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={isDisabled || isLoading}
          className={`btn-tactile w-full px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 ${
            isLoading
              ? 'btn-loading-sheen bg-emerald-700 text-white opacity-90 cursor-wait'
              : isDisabled
                ? 'bg-muted-surface text-faint cursor-not-allowed border border-line'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
          }`}
        >
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
          {isLoading ? 'Memproses...' : 'Cairkan Dana'}
        </button>
        {!isBalanceSufficient && selectedIds.length > 0 && (
          <p className="text-[11px] text-rose-700 dark:text-rose-400 font-semibold mt-2 text-center flex items-center justify-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> Saldo kas tidak cukup
          </p>
        )}
        {selectedIds.length === 0 && (
          <p className="text-[11px] text-muted mt-2 text-center">Pilih minimal 1 bon</p>
        )}

        <ConfirmModal
          open={confirmOpen}
          title="Konfirmasi Pencairan Dana"
          subtitle={`${item.technicianName} / ${selectedIds.length} Bon`}
          variant="emerald"
          confirmText="Cairkan Sekarang"
          loading={isLoading}
          onConfirm={executePayout}
          onClose={() => setConfirmOpen(false)}
        >
          <div className="bg-subtle border border-line rounded-xl p-4 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted">Total Dicairkan</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 text-sm">{formatRupiah(totalSelectedAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Sisa Saldo Setelah Cair</span>
              <span className="font-semibold text-ink">{formatRupiah(currentBalance - totalSelectedAmount)}</span>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">
              Referensi / Catatan Transfer (Opsional)
            </label>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              disabled={isLoading}
              placeholder="Contoh: TRF BCA #8821 / Tunai Kasir"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 placeholder:text-faint"
            />
            <p className="text-[11px] text-muted">Nomor referensi tampil di riwayat klaim teknisi & buku kas.</p>
          </div>
        </ConfirmModal>
      </td>
    </tr>
  );
}

// --- KOMPONEN KARTU MOBILE ---
function QueueCardMobile({ item, index, currentBalance }: { item: any, index: number, currentBalance: number }) {
  const [selectedIds, setSelectedIds] = useState<string[]>(item.expenses.map((e: any) => e.id));
  const [isLoading, setIsLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paymentRef, setPaymentRef] = useState('');

  const expenseIdsKey = item.expenses.map((e: any) => e.id).join(',');
  useEffect(() => {
    const currentIds = item.expenses.map((e: any) => e.id);
    const currentIdSet = new Set(currentIds);
    setSelectedIds(prev => {
      const validPrev = prev.filter(id => currentIdSet.has(id));
      return validPrev.length > 0 ? validPrev : currentIds;
    });
  }, [expenseIdsKey]);

  const handleToggle = (id: string) =>
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const handleToggleAll = () => {
    if (selectedIds.length === item.expenses.length) setSelectedIds([]);
    else setSelectedIds(item.expenses.map((e: any) => e.id));
  };

  const totalSelectedAmount = item.expenses
    .filter((e: any) => selectedIds.includes(e.id))
    .reduce((sum: number, e: any) => sum + Number(e.amount), 0);
  const isBalanceSufficient = currentBalance >= totalSelectedAmount;
  const isDisabled = selectedIds.length === 0 || !isBalanceSufficient;

  const executePayout = async () => {
    if (selectedIds.length === 0) return;
    setIsLoading(true);
    const formData = new FormData();
    formData.append('technicianId', item.technicianId);
    formData.append('expenseIds', JSON.stringify(selectedIds));
    if (paymentRef.trim()) {
      formData.append('paymentReference', paymentRef.trim());
    }
    const loadingToast = toast.loading('Memproses pencairan...');
    try {
      const res = await payoutTechnician(formData);
      toast.dismiss(loadingToast);
      if (res.success) {
        toast.success(res.message);
        setConfirmOpen(false);
        setPaymentRef('');
      } else {
        toast.error(res.message);
      }
    } catch {
      toast.dismiss(loadingToast);
      toast.error('Terjadi kesalahan sistem.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-surface rounded-xl border border-line flex flex-col overflow-hidden">
      <div className="bg-subtle px-4 py-2.5 border-b border-line flex justify-between items-center">
        <span className="text-xs font-semibold text-muted tabular-nums">Antrean #{index + 1}</span>
        <span className="bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border border-blue-200 dark:border-blue-800/70 tabular-nums">
          {item.expenses.length} Bon Masuk
        </span>
      </div>
      <div className="p-4 border-b border-line">
        <h3 className="font-bold text-ink text-base">{item.technicianName}</h3>
        <p className="text-xs text-muted mt-0.5 tabular-nums">NIK: {item.technicianNik}</p>
      </div>
      <div className="p-4 border-b border-line">
        <details className="group">
          <summary className="text-ink hover:bg-muted-surface font-semibold text-xs bg-subtle border border-line-strong px-3.5 py-2.5 rounded-lg w-full flex items-center justify-between transition-colors outline-none list-none cursor-pointer">
            Pilih Rincian Bon
            <ChevronDown className="w-4 h-4 text-muted group-open:rotate-180 transition-transform" />
          </summary>
          <div className="mt-3 bg-subtle p-3.5 rounded-lg border border-line">
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-line">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={selectedIds.length === item.expenses.length}
                  onChange={handleToggleAll}
                  className="w-4 h-4 rounded accent-ink"
                />
                Pilih Semua ({item.expenses.length})
              </label>
            </div>
            <ul className="space-y-3 text-xs text-body">
              {item.expenses.map((e: any) => (
                <li key={e.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <label className="flex items-start gap-2.5 w-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(e.id)}
                      onChange={() => handleToggle(e.id)}
                      className="mt-0.5 w-4 h-4 rounded accent-ink flex-shrink-0"
                    />
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="font-medium leading-relaxed text-ink">{e.description || 'Tidak ada keterangan'}</span>
                      {e.vehiclePlate && (
                        <span className="text-[11px] font-semibold text-body mt-0.5 flex items-center gap-1 tabular-nums">
                          <Car className="w-3 h-3 text-muted" /> {e.vehiclePlate}
                        </span>
                      )}
                      <div className="flex items-center gap-2.5 mt-1.5" onClick={ev => ev.preventDefault()}>
                        <span className="text-[11px] text-muted tabular-nums">{formatDate(e.expenseDate)}</span>
                        <QueueEvidenceViewer attachments={e.attachments} />
                      </div>
                    </div>
                    <span className="font-semibold text-ink bg-surface px-2 py-1 rounded border border-line whitespace-nowrap tabular-nums">
                      {formatRupiah(Number(e.amount))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
      <div className="p-4 flex flex-col gap-3.5">
        <div className="flex justify-between items-end border-b border-line border-dashed pb-3">
          <div>
            <p className="text-xs font-medium text-muted">Total Terpilih</p>
            <p className="text-xs text-ink font-semibold mt-0.5 tabular-nums">{selectedIds.length} Bon</p>
          </div>
          <p className={`text-xl font-bold tracking-tight tabular-nums ${selectedIds.length > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-faint'}`}>
            {formatRupiah(totalSelectedAmount)}
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={isDisabled || isLoading}
            className={`btn-tactile w-full px-4 py-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 ${
              isLoading
                ? 'btn-loading-sheen bg-emerald-700 text-white opacity-90 cursor-wait'
                : isDisabled
                  ? 'bg-muted-surface text-faint cursor-not-allowed border border-line'
                  : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
            {isLoading ? 'Memproses...' : 'Cairkan Dana'}
          </button>
          {!isBalanceSufficient && selectedIds.length > 0 && (
            <div className="mt-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 rounded-lg p-2.5 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-400">Saldo Kas Tidak Mencukupi</span>
            </div>
          )}
        </div>

        <ConfirmModal
          open={confirmOpen}
          title="Konfirmasi Pencairan Dana"
          subtitle={`${item.technicianName} / ${selectedIds.length} Bon`}
          variant="emerald"
          confirmText="Cairkan Sekarang"
          loading={isLoading}
          onConfirm={executePayout}
          onClose={() => setConfirmOpen(false)}
        >
          <div className="bg-subtle border border-line rounded-xl p-4 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-muted">Total Dicairkan</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400 text-sm">{formatRupiah(totalSelectedAmount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Sisa Saldo Setelah Cair</span>
              <span className="font-semibold text-ink">{formatRupiah(currentBalance - totalSelectedAmount)}</span>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-body">
              Referensi / Catatan Transfer (Opsional)
            </label>
            <input
              type="text"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              disabled={isLoading}
              placeholder="Contoh: TRF BCA #8821 / Tunai Kasir"
              className="w-full px-3.5 py-2.5 bg-surface border border-line-strong rounded-lg text-ink text-sm outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 placeholder:text-faint"
            />
            <p className="text-[11px] text-muted">Nomor referensi tampil di riwayat klaim teknisi & buku kas.</p>
          </div>
        </ConfirmModal>
      </div>
    </div>
  );
}

// --- KOMPONEN UTAMA EXPORT ---
export default function QueueListClient({ payoutsArray, currentBalance }: { payoutsArray: any[], currentBalance: number }) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPayouts = useMemo(() => {
    if (!searchQuery.trim()) return payoutsArray;
    const q = searchQuery.toLowerCase();
    return payoutsArray.filter((item) => {
      const name = item.technicianName.toLowerCase();
      const nik = item.technicianNik.toLowerCase();
      const phone = item.technicianPhone.toLowerCase();
      const totalAmount = String(item.totalAmount);

      if (name.includes(q) || nik.includes(q) || phone.includes(q) || totalAmount.includes(q)) {
        return true;
      }

      return item.expenses.some((e: any) => {
        const desc = (e.description || '').toLowerCase();
        const plate = (e.vehiclePlate || '').toLowerCase();
        const amt = String(e.amount);
        return desc.includes(q) || plate.includes(q) || amt.includes(q);
      });
    });
  }, [payoutsArray, searchQuery]);

  if (payoutsArray.length === 0) {
    return (
      <div className="p-14 text-center">
        <div className="w-12 h-12 mx-auto mb-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <p className="text-ink font-bold text-base">Antrean Bersih</p>
        <p className="text-muted text-sm mt-1">Tidak ada antrean tertunda, semua dana telah dicairkan.</p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 space-y-4">
      {/* SEARCH BAR */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama teknisi, NIK, deskripsi bon, plat nomor, atau nominal..."
          className="w-full pl-10 pr-10 py-2.5 bg-surface border border-line-strong rounded-lg text-sm text-ink placeholder:text-faint outline-none focus:border-ink focus:ring-2 focus:ring-ink/10 transition-colors"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-ink transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {searchQuery && (
        <p className="text-xs text-muted font-medium tabular-nums">
          Menampilkan {filteredPayouts.length} dari {payoutsArray.length} antrean
        </p>
      )}

      {filteredPayouts.length === 0 ? (
        <div className="p-12 text-center bg-subtle rounded-xl border border-dashed border-line-strong">
          <Search className="w-8 h-8 mx-auto text-faint mb-2.5" />
          <p className="text-ink font-semibold text-sm">Antrean Tidak Ditemukan</p>
          <p className="text-muted text-xs mt-1">Tidak ada data antrean yang cocok dengan pencarian &quot;{searchQuery}&quot;</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto hidden md:block border border-line rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-subtle text-muted text-[11px] uppercase tracking-wider font-semibold border-b border-line">
                  <th className="p-3.5 pl-6 w-14">No</th>
                  <th className="p-3.5">Identitas Teknisi</th>
                  <th className="p-3.5">Pilih Bon Pencairan</th>
                  <th className="p-3.5">Total Dicairkan</th>
                  <th className="p-3.5 pr-6 text-center min-w-[190px]">Aksi Transfer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredPayouts.map((item, index) => (
                  <QueueRowDesktop key={item.groupKey || item.technicianId} item={item} index={index} currentBalance={currentBalance} />
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden flex flex-col gap-3.5">
            {filteredPayouts.map((item, index) => (
              <QueueCardMobile key={item.groupKey || item.technicianId} item={item} index={index} currentBalance={currentBalance} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
