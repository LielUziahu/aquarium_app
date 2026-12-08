import React from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  MapPin,
  Shield,
  Sun,
  User,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { UserRole } from '../../types/models';

export function getRoleHebrewLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'מנהל מערכת';
    case 'teacher':
      return 'מורה';
    case 'duty':
      return 'תורן';
    case 'student':
    default:
      return 'תלמיד';
  }
}

export function RoleBadge({ role }: { role: UserRole }) {
  const styles: Record<UserRole, string> = {
    admin: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    teacher: 'bg-teal-100 text-teal-800 border-teal-200',
    duty: 'bg-amber-100 text-amber-900 border-amber-200',
    student: 'bg-sky-100 text-sky-800 border-sky-200',
  };

  const icons: Record<UserRole, React.ReactNode> = {
    admin: <Shield className="h-3.5 w-3.5" aria-hidden="true" />,
    teacher: <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />,
    duty: <Sun className="h-3.5 w-3.5" aria-hidden="true" />,
    student: <User className="h-3.5 w-3.5" aria-hidden="true" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[role]}`}
    >
      {icons[role]}
      {getRoleHebrewLabel(role)}
    </span>
  );
}

export function AquariumStatusBadge({ status }: { status: 'active' | 'closed' }) {
  if (status === 'closed') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
        לא פעיל
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      פעיל
    </span>
  );
}

export function CareStatusBadge({
  done,
  actionType,
  completedCount,
  dailyTarget = 1,
}: {
  done: boolean;
  actionType?: string;
  completedCount?: number;
  dailyTarget?: number;
}) {
  const target = dailyTarget > 1 ? dailyTarget : 1;
  const completed =
    typeof completedCount === 'number' ? completedCount : done ? target : 0;

  if (target > 1) {
    if (completed >= target) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          {completed}/{target} בוצעו
        </span>
      );
    }
    if (completed > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
          <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          {completed}/{target} האכלות
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
        <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
        0/{target} ממתין לטיפול
      </span>
    );
  }

  if (done) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        {actionType ? `${actionType} בוצעה` : 'בוצע'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
      <Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
      ממתין לטיפול
    </span>
  );
}

export function getIssueStatusHebrewLabel(
  status: 'open' | 'in_progress' | 'resolved'
): string {
  switch (status) {
    case 'open':
      return 'פתוחה';
    case 'in_progress':
      return 'בטיפול';
    case 'resolved':
      return 'טופלה';
  }
}

export function IssueStatusBadge({
  status,
  description,
}: {
  status: 'open' | 'in_progress' | 'resolved';
  description?: string;
}) {
  const styles: Record<'open' | 'in_progress' | 'resolved', string> = {
    open: 'border-rose-200 bg-rose-50 text-rose-800',
    in_progress: 'border-orange-200 bg-orange-50 text-orange-800',
    resolved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  };

  const icons: Record<'open' | 'in_progress' | 'resolved', React.ReactNode> = {
    open: <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden="true" />,
    in_progress: <Wrench className="h-3.5 w-3.5 shrink-0 text-orange-600" aria-hidden="true" />,
    resolved: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${styles[status]}`}
    >
      {icons[status]}
      <span>
        {description ? `תקלה: ${description}` : getIssueStatusHebrewLabel(status)}
      </span>
    </span>
  );
}

export function PurposeBadge({ purpose }: { purpose: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-xs font-semibold text-cyan-900">
      {purpose}
    </span>
  );
}

export function LocationBadge({ location }: { location?: string | null }) {
  const trimmed = location?.trim();
  if (!trimmed) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
      <MapPin className="h-3 w-3 shrink-0 text-teal-700" aria-hidden="true" />
      <span>{trimmed}</span>
    </span>
  );
}

export function HolidayBadge({ label = 'כולל שבתות וחגים' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
      <Sun className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
