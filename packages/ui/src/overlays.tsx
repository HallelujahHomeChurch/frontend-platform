import {useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {ExternalLink} from 'lucide-react';
import {
  Button as AriaButton,
  Dialog as AriaDialog,
  DialogTrigger,
  Heading,
  Menu as AriaMenu,
  MenuItem as AriaMenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover
} from 'react-aria-components';
import {Avatar, Button, type ButtonVariant} from './controls.js';

export interface MenuItem {
  id: string;
  label: string;
  href?: string;
  newWindow?: {label: string; blockedMessage: string};
  isDisabled?: boolean;
  isSelected?: boolean;
  shortcut?: string;
  variant?: 'default' | 'danger';
}

export interface MenuProps {
  label: string;
  items: MenuItem[];
  onAction: (id: string) => void;
  trigger?: ReactElement;
  header?: ReactNode;
  popoverClassName?: string;
  focusTriggerRef?: RefObject<HTMLButtonElement | null>;
}

function isMeaningfullyFocusable(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'));
}

function MenuItems({items, isSelectable}: {items: MenuItem[]; isSelectable: boolean}) {
  return items.map((item) => (
    <AriaMenuItem
      id={item.id}
      key={item.id}
      {...(item.href && !item.newWindow ? {href: item.href} : {})}
      aria-label={item.newWindow ? `${item.label}（${item.newWindow.label}）` : undefined}
      isDisabled={item.isDisabled}
      className={`hhc-menu__item hhc-menu__item--${item.variant ?? 'default'}${isSelectable ? ' hhc-menu__item--selectable' : ''}`}
    >
      {isSelectable ? <span className="hhc-menu__check" aria-hidden="true">✓</span> : null}
      <span className="hhc-menu__label">{item.label}</span>
      {item.newWindow ? <ExternalLink size={16} aria-hidden="true" /> : null}
      {item.shortcut ? <span className="hhc-menu__shortcut" aria-hidden="true">{item.shortcut}</span> : null}
    </AriaMenuItem>
  ));
}

function menuSelection(items: MenuItem[]) {
  const selectedItems = items.filter((item) => item.isSelected);
  if (selectedItems.length > 1) throw new Error('Menu items must have at most one selected item.');
  const isSelectable = items.some((item) => item.isSelected !== undefined);
  return {
    isSelectable,
    selectionProps: isSelectable ? {selectedKeys: new Set(selectedItems.map((item) => item.id)), selectionMode: 'single' as const} : {}
  };
}

export function Menu({label, items, onAction, trigger, header, popoverClassName, focusTriggerRef}: MenuProps) {
  const popoverRef = useRef<HTMLElement>(null);
  const pointerStartedOutsideRef = useRef(false);
  const triggerContainerRef = useRef<HTMLSpanElement>(null);
  const shouldRestoreFocusRef = useRef(true);
  const [isOpen, setOpen] = useState(false);
  const {isSelectable, selectionProps} = menuSelection(items);
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) shouldRestoreFocusRef.current = true;
    else if (shouldRestoreFocusRef.current) focusTriggerRef?.current?.focus();
  };
  useEffect(() => {
    // The portal ref may attach after this opening effect; the trigger is already mounted.
    const ownerDocument = triggerContainerRef.current?.ownerDocument;
    if (!isOpen || !ownerDocument) return;
    const onPointerDown = (event: PointerEvent) => {
      const popover = popoverRef.current;
      pointerStartedOutsideRef.current = event.button === 0 && (!popover || !event.composedPath().includes(popover)) && !(event.pointerType === 'touch' && triggerContainerRef.current && event.composedPath().includes(triggerContainerRef.current));
      if (pointerStartedOutsideRef.current) shouldRestoreFocusRef.current = !isMeaningfullyFocusable(event.target);
    };
    const onClick = (event: MouseEvent) => {
      const popover = popoverRef.current;
      if (!pointerStartedOutsideRef.current || (popover && event.composedPath().includes(popover))) return;
      pointerStartedOutsideRef.current = false;
      // Mouse presses only open React Aria menus; consume the closing click before its fallback reopens it.
      if (triggerContainerRef.current && event.composedPath().includes(triggerContainerRef.current)) event.stopPropagation();
      setOpen(false);
      if (shouldRestoreFocusRef.current) focusTriggerRef?.current?.focus();
    };
    ownerDocument.addEventListener('pointerdown', onPointerDown, true);
    ownerDocument.addEventListener('click', onClick, true);
    return () => {
      ownerDocument.removeEventListener('pointerdown', onPointerDown, true);
      ownerDocument.removeEventListener('click', onClick, true);
    };
  }, [focusTriggerRef, isOpen]);
  return (
    <span ref={triggerContainerRef} style={{display: 'contents'}}>
    <MenuTrigger isOpen={isOpen} onOpenChange={handleOpenChange}>
      {trigger ?? <AriaButton className="hhc-menu__trigger">{label}</AriaButton>}
      <Popover
        ref={popoverRef}
        className={['hhc-popover', 'hhc-menu__popover', popoverClassName].filter(Boolean).join(' ')}
        placement="bottom end"
        isNonModal
      >
        {header ? <div className="hhc-menu__header">{header}</div> : null}
        <AriaMenu {...selectionProps} aria-label={label} className="hhc-menu" onAction={(key) => onAction(String(key))}>
          <MenuItems items={items} isSelectable={isSelectable} />
        </AriaMenu>
      </Popover>
    </MenuTrigger>
    </span>
  );
}

export interface ContextMenuProps {
  label: string;
  items: MenuItem[];
  onAction: (id: string) => void;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  x: number;
  y: number;
  focusTriggerRef?: RefObject<HTMLElement | null>;
}

export function ContextMenu({label, items, onAction, isOpen, onOpenChange, x, y, focusTriggerRef}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({x, y});
  const {isSelectable, selectionProps} = menuSelection(items);

  const dismiss = useCallback(() => {
    onOpenChange(false);
    focusTriggerRef?.current?.focus();
  }, [focusTriggerRef, onOpenChange]);

  useLayoutEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const {width, height} = menuRef.current.getBoundingClientRect();
    setPosition({
      x: Math.max(0, Math.min(x, window.innerWidth - width)),
      y: Math.max(0, Math.min(y, window.innerHeight - height))
    });
  }, [isOpen, x, y]);

  useEffect(() => {
    if (!isOpen) return;
    const contextMenu = menuRef.current;
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    const dismissOnOutsidePointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) dismiss();
    };
    const dismissOnFocusLeave = (event: FocusEvent) => {
      if (!contextMenu?.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) onOpenChange(false);
    };
    document.addEventListener('keydown', dismissOnEscape);
    document.addEventListener('pointerdown', dismissOnOutsidePointer, true);
    contextMenu?.addEventListener('focusout', dismissOnFocusLeave);
    return () => {
      document.removeEventListener('keydown', dismissOnEscape);
      document.removeEventListener('pointerdown', dismissOnOutsidePointer, true);
      contextMenu?.removeEventListener('focusout', dismissOnFocusLeave);
    };
  }, [dismiss, isOpen, onOpenChange]);

  if (!isOpen) return null;

  return createPortal(
    <div ref={menuRef} className="hhc-popover hhc-context-menu" style={{left: position.x, top: position.y}}>
      <AriaMenu {...selectionProps} autoFocus="first" aria-label={label} className="hhc-menu" onAction={(key) => {
        onAction(String(key));
        dismiss();
      }}>
        <MenuItems items={items} isSelectable={isSelectable} />
      </AriaMenu>
    </div>,
    document.body
  );
}

interface DialogBaseProps {
  trigger?: ReactElement;
  title: string;
  header?: ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  isDismissable?: boolean;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  variant?: 'dialog' | 'drawer-left' | 'drawer-right';
  role?: 'dialog' | 'alertdialog';
  closeLabel?: string;
}

function DialogBase({trigger, title, header, children, isDismissable = true, isOpen, onOpenChange, variant = 'dialog', role = 'dialog', closeLabel = 'Close', fullScreenOnMobile}: DialogBaseProps & {fullScreenOnMobile?: boolean}) {
  const overlay = (
    <ModalOverlay className="hhc-modal-overlay" isDismissable={isDismissable} isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal className={`hhc-modal hhc-modal--${variant}${fullScreenOnMobile ? ' hhc-modal--mobile-full' : ''}`}>
        <AriaDialog role={role} className="hhc-dialog">
          {({close}) => (
            <>
              <header className="hhc-dialog__header">
                <Heading slot="title" className={header ? 'hhc-sr-only' : undefined}>{title}</Heading>
                {header ? <div className="hhc-dialog__header-content">{header}</div> : null}
                <AriaButton className="hhc-dialog__close" onPress={close} aria-label={closeLabel}>×</AriaButton>
              </header>
              <div className="hhc-dialog__body">{typeof children === 'function' ? children(close) : children}</div>
            </>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );

  return trigger ? <DialogTrigger isOpen={isOpen} onOpenChange={onOpenChange}>{trigger}{overlay}</DialogTrigger> : overlay;
}

export type DialogProps = Omit<DialogBaseProps, 'variant' | 'role' | 'header'>;

export function Dialog(props: DialogProps) {
  return <DialogBase {...props} />;
}

export interface AlertDialogProps extends Omit<DialogBaseProps, 'variant' | 'role' | 'children' | 'header'> {
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  confirmVariant?: Extract<ButtonVariant, 'primary' | 'danger'>;
  onConfirm: () => void | Promise<void>;
}

export function AlertDialog({description, confirmLabel, cancelLabel, confirmVariant = 'danger', onConfirm, ...props}: AlertDialogProps) {
  const [isPending, setPending] = useState(false);

  return (
    <DialogBase {...props} role="alertdialog" isDismissable={false}>
      {(close) => (
        <>
          <p>{description}</p>
          <div className="hhc-dialog__actions">
            <Button variant="secondary" isDisabled={isPending} onPress={close}>{cancelLabel}</Button>
            <Button
              variant={confirmVariant}
              isDisabled={isPending}
              onPress={async () => {
                setPending(true);
                try {
                  await onConfirm();
                  close();
                } catch {
                  // The caller owns error presentation; a failed action keeps the dialog open.
                } finally {
                  setPending(false);
                }
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </>
      )}
    </DialogBase>
  );
}

export interface DrawerProps extends Omit<DialogBaseProps, 'variant' | 'role'> {
  placement?: 'left' | 'right';
  /** Fill viewports up to 640px wide and use a 44px close target. */
  fullScreenOnMobile?: boolean;
}

export function Drawer({placement = 'right', ...props}: DrawerProps) {
  return <DialogBase {...props} variant={`drawer-${placement}`} />;
}

export interface AccountMenuProps {
  user: {name: string; email: string; avatarUrl?: string | null};
  links?: readonly AccountMenuLink[];
  labels: {menu: string; greeting: string; manageAccount?: string; signOut: string};
  manageAccountHref?: string;
  onSignOut: () => void;
}

export interface AccountMenuLink {
  id: string;
  label: string;
  href: string;
  newWindow?: {label: string; blockedMessage: string};
}

export function AccountMenu({user, links, labels, manageAccountHref, onSignOut}: AccountMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [blockedLink, setBlockedLink] = useState<AccountMenuLink | null>(null);
  const actions: MenuItem[] = [
    ...(links?.map((link) => ({...link, id: `account-link:${link.id}`})) ?? []),
    ...(labels.manageAccount && manageAccountHref ? [{id: 'manage', label: labels.manageAccount, href: manageAccountHref}] : []),
    {id: 'sign-out', label: labels.signOut, variant: 'danger' as const}
  ];
  return (
    <div className="hhc-account-menu">
      <Menu
        label={labels.menu}
        items={actions}
        popoverClassName="hhc-account-menu__popover"
        header={
          <div className="hhc-account-menu__identity">
            <span className="hhc-account-menu__identity-text" title={user.name || user.email}>{user.name || user.email}</span>
            {user.name && user.email ? <span className="hhc-account-menu__identity-text" title={user.email}>{user.email}</span> : null}
          </div>
        }
        focusTriggerRef={triggerRef}
        onAction={(id) => {
          if (id === 'sign-out') { onSignOut(); return; }
          const link = links?.find((item) => `account-link:${item.id}` === id);
          if (!link?.newWindow) return;
          // Open an empty same-origin document so a blocked popup is detectable;
          // noopener in window features returns null even when opening succeeds.
          let popup: Window | null = null;
          try {
            popup = window.open('about:blank', '_blank', 'popup,width=1280,height=800');
            if (!popup) { setBlockedLink(link); return; }
            popup.opener = null;
            popup.location.replace(link.href);
          } catch {
            popup?.close();
            setBlockedLink(link);
          }
        }}
        trigger={
          <AriaButton ref={triggerRef} className="hhc-account-menu__trigger" aria-label={labels.menu}>
            <Avatar name={user.name || user.email} src={user.avatarUrl} />
          </AriaButton>
        }
      />
      {blockedLink ? <Dialog title={blockedLink.label} isOpen onOpenChange={(open) => { if (!open) setBlockedLink(null); }}>
        <p>{blockedLink.newWindow?.blockedMessage}</p>
        <a href={blockedLink.href} target="_blank" rel="noopener noreferrer">{blockedLink.newWindow?.label}</a>
      </Dialog> : null}
    </div>
  );
}

type ProductAccountDestination = Pick<AccountMenuLink, 'label' | 'href'>;

export interface ProductAccountMenuProps extends Pick<AccountMenuProps, 'user' | 'labels' | 'onSignOut'> {
  destinations: {
    website: ProductAccountDestination;
    account: ProductAccountDestination;
    booking?: ProductAccountDestination;
    secureTransfer?: ProductAccountDestination;
    admin?: ProductAccountDestination;
  };
}

export function ProductAccountMenu({destinations, ...props}: ProductAccountMenuProps) {
  const {website, account, booking, secureTransfer, admin} = destinations;
  const links: AccountMenuLink[] = [
    {id: 'website', ...website},
    {id: 'account', ...account},
    ...(booking ? [{id: 'booking', ...booking}] : []),
    ...(secureTransfer ? [{id: 'secure-transfer', ...secureTransfer}] : []),
    ...(admin ? [{id: 'admin', ...admin}] : [])
  ];
  return <AccountMenu {...props} links={links} />;
}
