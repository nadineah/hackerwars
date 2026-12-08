import { redirect } from 'next/navigation';

/** Where the account page used to be. */
export default function Settings(): never {
  redirect('/account');
}
