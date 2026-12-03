// Everything is free now; the old pricing address leads to the support page.
import { redirect } from 'next/navigation';

export default function Pricing() {
  redirect('/support');
}
