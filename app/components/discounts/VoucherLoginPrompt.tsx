import {useEffect, useState} from 'react';
import {useLocation, useRouteLoaderData} from 'react-router';
import type {RootLoader} from '~/root';
import {cn} from '~/lib/utils';

/**
 * Whether the customer is logged in (from the root loader), or null while
 * that's still loading.
 */
export function useIsLoggedIn(): boolean | null {
  const root = useRouteLoaderData<RootLoader>('root');
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    Promise.resolve(root?.isLoggedIn)
      .then((value) => live && setLoggedIn(Boolean(value)))
      .catch(() => live && setLoggedIn(false));
    return () => {
      live = false;
    };
  }, [root?.isLoggedIn]);

  return loggedIn;
}

/**
 * "Log in to see your vouchers" for logged-out customers (vouchers are
 * per customer). After logging in they come back to the page they were on.
 * Shows nothing for logged-in customers.
 */
export function VoucherLoginPrompt({className}: {className?: string}) {
  const loggedIn = useIsLoggedIn();
  const {pathname, search} = useLocation();
  if (loggedIn !== false) return null;

  const loginUrl = `/account/login?${new URLSearchParams({return_to: pathname + search})}`;

  return (
    <p className={cn('text-sm text-mid-grey', className)}>
      {/* A full page load: login redirects to Shopify's sign-in page */}
      <a href={loginUrl} className="text-black font-medium underline underline-offset-2">
        Log in
      </a>{' '}
      to see your vouchers
    </p>
  );
}
