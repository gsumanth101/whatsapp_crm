import { redirect } from 'next/navigation';

export default function SettingsAiRedirectPage() {
  redirect('/settings?tab=ai');
}
