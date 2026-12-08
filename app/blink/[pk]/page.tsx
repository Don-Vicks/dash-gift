// /blink/<pk> is the share URL for the Try-it Blink (actions.json maps it to /api/actions/claim/<pk>).
// Blink clients read the action; a person opening it in a browser lands on the zero-funds demo.
import { redirect } from 'next/navigation';

export default function BlinkPage() {
  redirect('/demo');
}
