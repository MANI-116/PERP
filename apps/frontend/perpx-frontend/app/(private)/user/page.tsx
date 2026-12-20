import { redirect } from 'next/navigation';

/** The old account page. Its content now lives on Portfolio (value, positions, past orders) and Wallet (funds). */
export default function UserPage() {
  redirect('/portfolio');
}
