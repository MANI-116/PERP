import { SignInScreen } from '@/components/auth/SignInScreen';

/** Sign-up is the sign-in screen with the create-account form open. */
export default function SignUpPage() {
  return <SignInScreen initialMode="create" />;
}
