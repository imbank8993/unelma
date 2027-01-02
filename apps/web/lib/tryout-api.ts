import type { TryoutRegistrationInput, TryoutSchedule } from '@acca-cbt/shared';
import { apiGet, apiSend } from './api/client';

export interface TryoutRegistration {
  id: string;
  email: string;
  full_name: string;
  school_name: string;
  city: string;
  province: string;
  guardian_whatsapp: string | null;
  guardian_consent_at: string;
  marketing_opt_in: boolean;
  created_at: string;
}

export interface MyTryout {
  open: boolean;
  email: string;
  full_name: string;
  is_student: boolean;
  registration: TryoutRegistration | null;
}

export const getMyTryout = () => apiGet<MyTryout>('/api/tryout-akbar/me');
export const registerTryout = (input: TryoutRegistrationInput) =>
  apiSend<{ registration: TryoutRegistration }>('/api/tryout-akbar/register', input, 'POST', { timeoutMs: 20_000 });
export const getTryoutRegistrations = () =>
  apiGet<{ open: boolean; schedule: TryoutSchedule; class_name: string; registrations: TryoutRegistration[] }>('/api/tryout-akbar/admin');
export const getTryoutSchedule = () => apiGet<{ open: boolean; schedule: TryoutSchedule }>('/api/tryout-akbar/schedule');
export const updateTryoutSchedule = (schedule: TryoutSchedule) =>
  apiSend<{ open: boolean; schedule: TryoutSchedule }>('/api/tryout-akbar/schedule', schedule, 'PUT', { timeoutMs: 20_000 });
