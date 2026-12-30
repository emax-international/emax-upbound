import {isVoucherLine} from '~/lib/cartVoucher';
import {
  type CartViewPayload,
  useAnalytics,
  useOptimisticCart,
} from '@shopify/hydrogen';
import {Menu, User, X} from 'lucide-react';
import {AnimatePresence, motion} from 'motion/react';
import {Suspense, useEffect, useState} from 'react';
import {Await, NavLink, useAsyncValue, useLocation} from 'react-router';
import type {
  CartApiQueryFragment,
  HeaderQuery,
} from 'types/storefrontapi.generated';
import {useAside} from '~/components/Aside';
import {cn} from '~/lib/utils';
import Logo from './icons/Logo';
import {Button} from './ui/button';

export type HeaderProps = {
  header: HeaderQuery;
  cart: Promise<CartApiQueryFragment | null>;
  isLoggedIn: Promise<boolean>;
  publicStoreDomain: string;
  isBannerOpened: boolean;
  /** Logo + cart only, e.g. on landing pages */
  hideMenu?: boolean;
};

type Viewport = 'desktop' | 'mobile';

export function Header({
  header,
  isLoggedIn,
  cart,
  publicStoreDomain,
  isBannerOpened,
  hideMenu,
}: HeaderProps) {
  const {menu} = header;

  return (
    <header
      className={cn(
        'header',
        // The banner is a fixed 50px on all screens
        isBannerOpened && 'mt-[50px]',
      )}
    >
      {/* Mobile Header */}
      <div className="w-full lg:hidden">
        <HeaderMobile
          header={header}
          isLoggedIn={isLoggedIn}
          cart={cart}
          publicStoreDomain={publicStoreDomain}
          isBannerOpened={isBannerOpened}
          hideMenu={hideMenu}
        />
      </div>

      {/* Desktop Header */}
      <div className="hidden lg:flex w-full justify-between items-center">
        {hideMenu ? (
          <div />
        ) : (
          <HeaderMenu
            menu={menu}
            viewport="desktop"
            primaryDomainUrl={header.shop.primaryDomain.url}
            publicStoreDomain={publicStoreDomain}
          />
        )}
        {/* placeholder for the logo since logo is outside */}
        <div className="w-[120px]" />
        {hideMenu ? (
          <div />
        ) : (
          <HeaderCtas isLoggedIn={isLoggedIn} cart={cart} />
        )}
      </div>

      {/* Without the menu, the cart is a bag tab pinned to the right edge */}
      {hideMenu && (
        <div
          className={cn(
            'fixed right-0 z-10',
            // Below the mobile header bar; level with the logo on desktop
            !isBannerOpened ? 'top-20 lg:top-4' : 'top-[122px] lg:top-[66px]',
          )}
        >
          <CartToggle cart={cart} variant="tab" />
        </div>
      )}
    </header>
  );
}

export function HeaderMenu({
  menu,
  primaryDomainUrl,
  viewport,
  publicStoreDomain,
  isLoggedIn,
}: {
  menu: HeaderProps['header']['menu'];
  primaryDomainUrl: HeaderProps['header']['shop']['primaryDomain']['url'];
  viewport: Viewport;
  publicStoreDomain: HeaderProps['publicStoreDomain'];
  isLoggedIn?: HeaderProps['isLoggedIn'];
}) {
  const {close} = useAside();

  const items = (menu || FALLBACK_HEADER_MENU).items.flatMap((item) => {
    if (!item.url) return [];
    // if the url is internal, we strip the domain
    const url =
      item.url.includes('myshopify.com') ||
      item.url.includes(publicStoreDomain) ||
      item.url.includes(primaryDomainUrl)
        ? new URL(item.url).pathname
        : item.url;
    return [{id: item.id, title: item.title, url}];
  });

  // Mobile: a plain left-aligned list in the dropdown panel; the links come
  // from the Shopify header menu (order and items are set there). Sign in /
  // Account is the person icon in the bar.
  if (viewport === 'mobile') {
    return (
      <nav className="flex flex-col items-start gap-4 lg:hidden" role="navigation">
        {items.map((item) => (
          <NavLink
            key={item.id}
            end
            onClick={close}
            prefetch="intent"
            to={item.url}
            className={({isActive, isPending}) =>
              cn(
                'text-2xl leading-tight capitalize text-black',
                isActive && 'underline underline-offset-4',
                isPending && 'text-mid-grey',
              )
            }
          >
            {item.title}
          </NavLink>
        ))}
      </nav>
    );
  }

  return (
    <nav className="hidden lg:flex items-center gap-1" role="navigation">
      {items.map((item) => (
        <NavLink
          key={item.id}
          className="header-menu-item"
          end
          onClick={close}
          prefetch="intent"
          style={activeLinkStyle}
          to={item.url}
        >
          <Button size="sm" variant="glass-default">
            {item.title}
          </Button>
        </NavLink>
      ))}
    </nav>
  );
}

function HeaderCtas({
  isLoggedIn,
  cart,
}: Pick<HeaderProps, 'isLoggedIn' | 'cart'>) {
  return (
    <nav className="flex items-center gap-1" role="navigation">
      {/* <HeaderSearch viewport="desktop" /> */}
      <NavLink
        prefetch="intent"
        to="/store-locator"
        style={activeLinkStyle}
        className="hidden lg:block"
      >
        <Button size="sm" variant="glass-default">
          Find Us
        </Button>
      </NavLink>
      <span className="hidden lg:block text-black/30" aria-hidden="true">
        |
      </span>
      <NavLink
        prefetch="intent"
        to="/account"
        style={activeLinkStyle}
        className="hidden lg:block"
      >
        <Button size="sm" variant="glass-default">
          <Suspense fallback="Sign in">
            <Await resolve={isLoggedIn} errorElement="Sign in">
              {(isLoggedIn) => (isLoggedIn ? 'Account' : 'Sign in')}
            </Await>
          </Suspense>
        </Button>
      </NavLink>
      <CartToggle cart={cart} />
    </nav>
  );
}

export function HeaderMobile({
  header,
  isLoggedIn,
  cart,
  publicStoreDomain,
  isBannerOpened,
  hideMenu,
}: HeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const location = useLocation();

  // Close menu when route changes
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="relative">
      {/* Tapping anywhere outside the panel closes the menu; the page stays
          visible behind it */}
      {isMenuOpen && (
        <div
          className="fixed inset-0 z-0"
          aria-hidden
          onClick={() => setIsMenuOpen(false)}
        />
      )}
      <div className="relative p-2 rounded-xl bg-mid-grey/20 backdrop-blur-lg">
        {/* Menu + account | logo | cart */}
        <div className="flex justify-between items-center relative">
          {hideMenu ? (
            <div />
          ) : (
            <div className="flex items-center">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setIsMenuOpen(!isMenuOpen)}
                className="!px-2"
                aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={isMenuOpen}
              >
                {isMenuOpen ? <X size={16} /> : <Menu size={16} />}
              </Button>
              <NavLink
                prefetch="intent"
                to="/account"
                className="flex items-center justify-center p-2"
                aria-label="Account"
              >
                <User size={16} strokeWidth={1.75} />
              </NavLink>
            </div>
          )}
          <NavLink
            prefetch="intent"
            to="/"
            end
            className={cn(isBannerOpened ? 'top-11' : 'top-4')}
          >
            <Logo
              width={152}
              height={33}
              className="text-white absolute left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%]"
            />
          </NavLink>
          {hideMenu ? <div className="h-8" /> : <CartToggle cart={cart} />}
        </div>
        {/* Dropdown: grows down from the bar, only as tall as its links */}
        <AnimatePresence>
          {isMenuOpen && (
            <motion.div
              initial={{opacity: 0, height: 0}}
              animate={{opacity: 1, height: 'auto'}}
              exit={{opacity: 0, height: 0}}
              transition={{duration: 0.25, ease: 'easeOut'}}
              className="overflow-hidden"
            >
              <div className="px-5 pt-8 pb-24">
                <HeaderMenu
                  menu={header.menu}
                  viewport="mobile"
                  primaryDomainUrl={header.shop.primaryDomain.url}
                  publicStoreDomain={publicStoreDomain}
                  isLoggedIn={isLoggedIn}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

type CartVariant = 'default' | 'tab';

function CartBadge({
  count,
  variant = 'default',
}: {
  count: number | null;
  variant?: CartVariant;
}) {
  const {open} = useAside();
  const {publish, shop, cart, prevCart} = useAnalytics();

  if (variant === 'tab') {
    // Bag tab pinned to the right edge (landing pages without the menu)
    return (
      <a
        href="/cart"
        onClick={(e) => {
          e.preventDefault();
          open('cart');
          publish('cart_viewed', {
            cart,
            prevCart,
            shop,
            url: window.location.href || '',
          } as CartViewPayload);
        }}
        aria-label={count ? `Cart (${count} items)` : 'Cart'}
        className="relative flex items-center pl-5 pr-4 py-3 lg:pl-6 lg:pr-5 lg:py-4 rounded-l-full bg-mid-grey/40 backdrop-blur-2xl text-white"
      >
        <BagIcon className="size-6 lg:size-7" />
        {(count ?? 0) > 0 && (
          <span className="absolute top-1.5 left-3 flex items-center justify-center rounded-full typo-caption text-mint size-[18px] bg-black">
            {count}
          </span>
        )}
      </a>
    );
  }

  return (
    <>
      {/* mobile */}
      <a
        href="/cart"
        onClick={(e) => {
          e.preventDefault();
          open('cart');
          publish('cart_viewed', {
            cart,
            prevCart,
            shop,
            url: window.location.href || '',
          } as CartViewPayload);
        }}
        className="relative block lg:hidden mr-2"
      >
        <Button
          size="sm"
          variant="link"
          className="flex p-0 items-center typo-caption-responsive-uppercase leading-none h-fit"
        >
          Cart
          {(count ?? 0) > 0 && (
            <div className="flex items-center justify-center rounded-full text-mint size-[18px] bg-black">
              {count}
            </div>
          )}
        </Button>
      </a>

      {/* desktop */}
      <a
        href="/cart"
        onClick={(e) => {
          e.preventDefault();
          open('cart');
          publish('cart_viewed', {
            cart,
            prevCart,
            shop,
            url: window.location.href || '',
          } as CartViewPayload);
        }}
        className="relative hidden lg:block"
      >
        <Button size="sm" variant="glass-default">
          Cart
        </Button>
        {(count ?? 0) > 0 && (
          <div className="absolute flex items-center justify-center rounded-full typo-caption text-mint -top-2 right-0 w-[18px] h-[18px] bg-black">
            {count}
          </div>
        )}
      </a>
    </>
  );
}

function CartToggle({
  cart,
  variant,
}: Pick<HeaderProps, 'cart'> & {variant?: CartVariant}) {
  return (
    <Suspense fallback={<CartBadge count={null} variant={variant} />}>
      <Await resolve={cart}>
        <CartBanner variant={variant} />
      </Await>
    </Suspense>
  );
}

function BagIcon({className}: {className?: string}) {
  return (
    // Traced from the design's bag icon (697×754 artboard)
    <svg
      viewBox="0 0 697 754"
      fill="none"
      stroke="currentColor"
      strokeWidth={24}
      aria-hidden="true"
      className={className}
    >
      {/* body: straight top edge, sloping sides, rounded bottom corners */}
      <path
        d="M105 175H592L685 655Q697 742 610 742H87Q0 742 12 655Z"
        strokeLinejoin="round"
      />
      {/* handle above the top edge */}
      <path d="M207 175A141 163 0 0 1 490 175" />
      {/* curve below the top edge */}
      <path d="M207 262A141 128 0 0 0 490 262" />
    </svg>
  );
}

function CartBanner({variant}: {variant?: CartVariant}) {
  const originalCart = useAsyncValue() as CartApiQueryFragment | null;
  const cart = useOptimisticCart(originalCart);
  const count = cart?.lines?.nodes
    ? cart.lines.nodes
        .filter((l) => !l.attributes?.some((a) => a.key === '_is_free_gift' && a.value === 'true') && !isVoucherLine(l))
        .reduce((sum, l) => sum + l.quantity, 0)
    : 0;
  return <CartBadge count={count} variant={variant} />;
}

const FALLBACK_HEADER_MENU = {
  id: 'gid://shopify/Menu/199655587896',
  items: [
    {
      id: 'gid://shopify/MenuItem/461609500728',
      resourceId: null,
      tags: [],
      title: 'Collections',
      type: 'HTTP',
      url: '/collections',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609533496',
      resourceId: null,
      tags: [],
      title: 'Blog',
      type: 'HTTP',
      url: '/blogs/journal',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609566264',
      resourceId: null,
      tags: [],
      title: 'Policies',
      type: 'HTTP',
      url: '/policies',
      items: [],
    },
    {
      id: 'gid://shopify/MenuItem/461609599032',
      resourceId: 'gid://shopify/Page/92591030328',
      tags: [],
      title: 'About',
      type: 'PAGE',
      url: '/pages/about',
      items: [],
    },
  ],
};

function activeLinkStyle({
  isActive,
  isPending,
}: {
  isActive: boolean;
  isPending: boolean;
}) {
  return {
    fontWeight: isActive ? 'bold' : undefined,
    color: isPending ? 'grey' : 'black',
  };
}
