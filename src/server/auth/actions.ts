'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isBuyerLocale, type BuyerLocale } from '@/i18n/buyer/locale';
import { deleteAccount } from './delete-account';
import { getAuth } from './index';
import { rememberLocale } from './locale';
import { requireHost } from './session';

export async function deleteAccountAction(formData: FormData): Promise<void> {
  const host = await requireHost('/dashboard/account');
  // The form asks for the address, and the server checks it: this cannot be undone.
  if (String(formData.get('confirmEmail') ?? '').trim().toLowerCase() !== host.email.toLowerCase()) redirect('/dashboard/account?problem=email');
  await deleteAccount(host.id);
  const auth = await getAuth();
  // The session went with the account. What is left is the cookie.
  await auth.api.signOut({ headers: await headers() }).catch(() => {});
  redirect('/sign-in?deleted=1');
}

export async function chooseLocaleAction(locale: BuyerLocale): Promise<void> {
  if (!isBuyerLocale(locale)) return;
  await rememberLocale(locale);
  revalidatePath('/', 'layout');
}
