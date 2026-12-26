import {useEffect, useId, useRef, useState, type ReactNode, type RefObject} from 'react';
import {parseDate} from '@internationalized/date';
import {OTPInput, type OTPInputProps} from 'input-otp';
import {ArrowLeft, ChevronDown, Search, X} from 'lucide-react';
import {
  Button as AriaButton,
  type ButtonProps as AriaButtonProps,
  Calendar,
  CalendarCell,
  CalendarMonthPicker,
  CalendarYearPicker,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog as AriaDialog,
  FieldError,
  Group,
  Heading,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  SearchField,
  Select as AriaSelect,
  SelectValue,
  Switch as AriaSwitch,
  type SwitchProps as AriaSwitchProps,
  Tab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
  Text,
  TextField,
  type TextFieldProps
} from 'react-aria-components';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'soft' | 'danger' | 'outline' | 'tertiary';

export interface ButtonProps extends AriaButtonProps {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
}

export function Button({variant = 'primary', size = 'md', className, ...props}: ButtonProps) {
  const normalizedVariant = variant === 'outline' ? 'secondary' : variant === 'tertiary' ? 'ghost' : variant;
  return (
    <AriaButton
      {...props}
      className={({isDisabled, isFocusVisible}) =>
        [
          'hhc-button',
          `hhc-button--${normalizedVariant}`,
          `hhc-button--${size}`,
          isDisabled && 'is-disabled',
          isFocusVisible && 'is-focus-visible',
          typeof className === 'string' ? className : ''
        ]
          .filter(Boolean)
          .join(' ')
      }
    />
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  icon: ReactNode;
}

export function IconButton({icon, ...props}: IconButtonProps) {
  return <Button {...props} className="hhc-icon-button">{icon}</Button>;
}

export interface SwitchProps extends Omit<AriaSwitchProps, 'children'> {
  label: string;
  description?: string;
}

export function Switch({label, description, className, ...props}: SwitchProps) {
  return (
    <AriaSwitch
      {...props}
      aria-label={props['aria-label'] ?? label}
      className={({isDisabled, isFocusVisible, isSelected}) => [
        'hhc-switch',
        isDisabled && 'is-disabled',
        isFocusVisible && 'is-focus-visible',
        isSelected && 'is-selected',
        typeof className === 'string' ? className : ''
      ].filter(Boolean).join(' ')}
    >
      <span className="hhc-switch__track" aria-hidden="true"><span className="hhc-switch__thumb" /></span>
      <span className="hhc-switch__copy">
        <span className="hhc-switch__label">{label}</span>
        {description ? <span className="hhc-switch__description">{description}</span> : null}
      </span>
    </AriaSwitch>
  );
}

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';
}

export function Avatar({name, src, size = 'md', className}: AvatarProps) {
  return (
    <span className={['hhc-avatar', `hhc-avatar--${size}`, className].filter(Boolean).join(' ')} aria-label={name}>
      {src ? <img src={src} alt="" /> : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}

export interface FieldProps extends TextFieldProps {
  label: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
}

export function Field({label, description, errorMessage, placeholder, ...props}: FieldProps) {
  return (
    <TextField {...props} className="hhc-field" isInvalid={Boolean(errorMessage) || props.isInvalid}>
      <Label>{label}</Label>
      <Input placeholder={placeholder} />
      {description ? <Text slot="description">{description}</Text> : null}
      <FieldError>{errorMessage}</FieldError>
    </TextField>
  );
}

export interface SelectItem {
  id: string;
  label: string;
  ariaLabel?: string;
  isDisabled?: boolean;
}

function isMeaningfullyFocusable(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'));
}

export interface SelectProps {
  label: string;
  placeholder?: string;
  items: SelectItem[];
  variant?: 'default' | 'utility' | 'ghost';
  selectedKey?: string;
  defaultSelectedKey?: string;
  onSelectionChange?: (key: string) => void;
  isDisabled?: boolean;
  className?: string;
  triggerClassName?: string;
  hideLabel?: boolean;
}

export function Select({label, placeholder, items, variant = 'default', selectedKey, defaultSelectedKey, onSelectionChange, className, triggerClassName, hideLabel, ...props}: SelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLElement>(null);
  const pointerStartedOutsideRef = useRef(false);
  const shouldRestoreFocusRef = useRef(true);
  const [uncontrolledSelectedKey, setUncontrolledSelectedKey] = useState(defaultSelectedKey);
  const [isOpen, setOpen] = useState(false);
  const normalizedVariant = variant === 'ghost' ? 'utility' : variant;
  const selectedItem = items.find((item) => item.id === (selectedKey ?? uncontrolledSelectedKey));
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) shouldRestoreFocusRef.current = true;
    else if (shouldRestoreFocusRef.current) triggerRef.current?.focus();
  };
  useEffect(() => {
    const popover = popoverRef.current;
    if (!isOpen || !popover) return;
    const ownerDocument = popover.ownerDocument;
    const onPointerDown = (event: PointerEvent) => {
      pointerStartedOutsideRef.current = event.button === 0 && !event.composedPath().includes(popover);
      if (pointerStartedOutsideRef.current) shouldRestoreFocusRef.current = !isMeaningfullyFocusable(event.target);
    };
    const onClick = (event: MouseEvent) => {
      if (!pointerStartedOutsideRef.current || event.composedPath().includes(popover)) return;
      pointerStartedOutsideRef.current = false;
      // Touch presses activate on click. Consume the closing click so it
      // cannot reopen the trigger after this capture listener dismisses it.
      if (triggerRef.current && event.composedPath().includes(triggerRef.current)) {
        event.stopPropagation();
        shouldRestoreFocusRef.current = true;
      }
      setOpen(false);
      if (shouldRestoreFocusRef.current) triggerRef.current?.focus();
    };
    ownerDocument.addEventListener('pointerdown', onPointerDown, true);
    ownerDocument.addEventListener('click', onClick, true);
    return () => {
      ownerDocument.removeEventListener('pointerdown', onPointerDown, true);
      ownerDocument.removeEventListener('click', onClick, true);
    };
  }, [isOpen]);
  return (
    <AriaSelect
      {...props}
      placeholder={placeholder}
      selectedKey={selectedKey}
      defaultSelectedKey={defaultSelectedKey}
      isOpen={isOpen}
      className={['hhc-select', `hhc-select--${normalizedVariant}`, className].filter(Boolean).join(' ')}
      onSelectionChange={(key) => {
        const nextKey = String(key);
        setUncontrolledSelectedKey(nextKey);
        onSelectionChange?.(nextKey);
      }}
      onOpenChange={handleOpenChange}
    >
      <Label className={hideLabel ? 'hhc-sr-only' : undefined}>{label}</Label>
      <AriaButton ref={triggerRef} className={['hhc-select__trigger', `hhc-select__trigger--${normalizedVariant}`, triggerClassName].filter(Boolean).join(' ')}>
        <SelectValue>{({selectedText}) => selectedItem ? <><span aria-hidden="true">{selectedItem.label}</span><span className="hhc-sr-only">{selectedItem.ariaLabel ?? selectedItem.label}</span></> : selectedText || placeholder || 'Select an item'}</SelectValue>
        <ChevronDown aria-hidden="true" className="hhc-select__chevron" />
      </AriaButton>
      <Popover
        ref={popoverRef}
        className="hhc-popover hhc-select__popover"
        isNonModal
      >
        <ListBox className="hhc-listbox">
          {items.map((item) => (
            <ListBoxItem id={item.id} key={item.id} isDisabled={item.isDisabled} aria-label={item.ariaLabel} textValue={item.ariaLabel ?? item.label} className="hhc-listbox__item">
              <span>{item.label}</span><span className="hhc-select__check" aria-hidden="true">✓</span>
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}

export interface SearchInputProps {
  label: string;
  clearLabel: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hideLabel?: boolean;
  isDisabled?: boolean;
  maxLength?: number;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}

/** A persistent filter. The parent owns the query and the results. */
export function SearchInput({label, clearLabel, value, onChange, placeholder, hideLabel, isDisabled, maxLength, inputRef, className}: SearchInputProps) {
  const id = useId();
  const localRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? localRef;
  return <div className={['hhc-search-input', className].filter(Boolean).join(' ')}>
    {!hideLabel && <label htmlFor={id}>{label}</label>}
    <div className="hhc-search-input__control">
      <Search size={16} aria-hidden="true" />
      <input id={id} ref={ref} type="search" autoComplete="off" aria-label={hideLabel ? label : undefined}
        placeholder={placeholder} value={value} disabled={isDisabled} maxLength={maxLength}
        onChange={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          // Filtering inside an editor must not submit the enclosing form.
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
        }} />
      {value && <button type="button" disabled={isDisabled} aria-label={clearLabel} onClick={() => {
        onChange('');
        ref.current?.focus({preventScroll: true});
      }}><X size={16} aria-hidden="true" /></button>}
    </div>
  </div>;
}

export interface ExpandableSearchFieldProps {
  label: string;
  submitLabel: string;
  clearLabel: string;
  closeLabel?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  onSubmit?: (value: string) => void;
  onClear?: () => void;
  onExpandedChange?: (expanded: boolean) => void;
  allowEmptySubmit?: boolean;
  isDisabled?: boolean;
  mobileBehavior?: 'inline' | 'header-overlay';
}

export function ExpandableSearchField({label, submitLabel, clearLabel, closeLabel, placeholder, value, defaultValue = '', onChange, onSubmit, onClear, onExpandedChange, allowEmptySubmit = false, isDisabled, mobileBehavior = 'inline'}: ExpandableSearchFieldProps) {
  const [isExpanded, setExpanded] = useState(false);
  const [query, setQuery] = useState(value ?? defaultValue);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (value !== undefined) setQuery(value);
  }, [value]);

  useEffect(() => {
    if (isExpanded) inputRef.current?.focus({preventScroll: true});
  }, [isExpanded]);

  function collapse({restoreFocus = false} = {}) {
    setExpanded(false);
    onExpandedChange?.(false);
    if (restoreFocus) triggerRef.current?.focus({preventScroll: true});
  }

  function submit() {
    const trimmed = query.trim();
    if (!trimmed && !allowEmptySubmit) {
      collapse({restoreFocus: true});
      return;
    }
    onSubmit?.(trimmed);
    collapse({restoreFocus: true});
  }

  useEffect(() => {
    if (!isExpanded) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) collapse();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  });

  return (
    <div
      ref={rootRef}
      className={`hhc-expandable-search${mobileBehavior === 'header-overlay' ? ' hhc-expandable-search--header-overlay' : ''}`}
      data-expanded={isExpanded}
      data-closeable={Boolean(closeLabel)}
      onKeyDownCapture={(event) => {
        // Keep SearchField from submitting IME confirmation or clearing on dismissal.
        if (event.key === 'Enter' && event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
        } else if (event.key === 'Escape' && isExpanded) {
          event.preventDefault();
          event.stopPropagation();
          collapse({restoreFocus: true});
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) collapse();
      }}
    >
      {closeLabel && isExpanded ? <AriaButton className="hhc-expandable-search__close" aria-label={closeLabel} onPress={() => collapse({restoreFocus: true})}><ArrowLeft aria-hidden="true" /></AriaButton> : null}
      <SearchField
        aria-label={label}
        className="hhc-expandable-search__field"
        value={query}
        onChange={(nextValue) => {
          setQuery(nextValue);
          onChange?.(nextValue);
        }}
        onSubmit={submit}
      >
        <Input ref={inputRef} placeholder={placeholder} />
        {query ? (
          <AriaButton
            className="hhc-expandable-search__clear"
            aria-label={clearLabel}
            onPress={() => {
              setQuery('');
              onChange?.('');
              onClear?.();
              inputRef.current?.focus({preventScroll: true});
            }}
          >×</AriaButton>
        ) : null}
      </SearchField>
      <AriaButton
        ref={triggerRef}
        className="hhc-expandable-search__trigger"
        aria-label={isExpanded ? submitLabel : label}
        isDisabled={isDisabled}
        onPress={() => {
          if (isExpanded) submit();
          else {setExpanded(true); onExpandedChange?.(true);}
        }}
      >
        <Search aria-hidden="true" className="hhc-expandable-search__icon" />
      </AriaButton>
    </div>
  );
}

export interface DatePickerProps {
  quickNavigation?: boolean;
  minValue?: string;
  label: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  labels: {calendar: string; previous: string; next: string};
  isDisabled?: boolean;
  isRequired?: boolean;
}

export function DatePicker({label, value, minValue, onChange, labels, quickNavigation, ...props}: DatePickerProps) {
  return (
    <AriaDatePicker
      {...props}
      className="hhc-date-picker"
      minValue={minValue ? parseDate(minValue) : undefined}
      value={value ? parseDate(value) : null}
      onChange={(date) => onChange(date?.toString() ?? null)}
    >
      <Label>{label}</Label>
      <Group className="hhc-date-picker__group">
        <DateInput className="hhc-date-picker__input">
          {(segment) => <DateSegment segment={segment} className="hhc-date-picker__segment" />}
        </DateInput>
        <AriaButton className="hhc-date-picker__trigger" aria-label={labels.calendar}>
          <span aria-hidden="true">▦</span>
        </AriaButton>
      </Group>
      <Popover className="hhc-popover hhc-date-picker__popover">
        <AriaDialog className="hhc-date-picker__dialog">
          <Calendar className="hhc-calendar">
            <header className="hhc-calendar__header">
              <AriaButton slot="previous" className="hhc-calendar__nav" aria-label={labels.previous}>‹</AriaButton>
              {quickNavigation ? <div className="hhc-calendar__jump">
                <Heading className="hhc-sr-only" />
                <CalendarYearPicker visibleYears={250}>
                  {picker => <select aria-label={picker['aria-label']} value={picker.value}
                    onChange={event => picker.onChange(Number(event.target.value))}>
                    {picker.items.map(item => <option key={item.id} value={item.id}>{item.formatted}</option>)}
                  </select>}
                </CalendarYearPicker>
                <CalendarMonthPicker format="short">
                  {picker => <select aria-label={picker['aria-label']} value={picker.value}
                    onChange={event => picker.onChange(Number(event.target.value))}>
                    {picker.items.map(item => <option key={item.id} value={item.id}>{item.formatted}</option>)}
                  </select>}
                </CalendarMonthPicker>
              </div> : <Heading />}
              <AriaButton slot="next" className="hhc-calendar__nav" aria-label={labels.next}>›</AriaButton>
            </header>
            <CalendarGrid className="hhc-calendar__grid">
              <CalendarGridHeader>
                {(day) => <CalendarHeaderCell className="hhc-calendar__weekday">{day}</CalendarHeaderCell>}
              </CalendarGridHeader>
              <CalendarGridBody>
                {(date) => <CalendarCell date={date} className="hhc-calendar__cell" />}
              </CalendarGridBody>
            </CalendarGrid>
          </Calendar>
        </AriaDialog>
      </Popover>
    </AriaDatePicker>
  );
}

export interface TabsProps {
  label: string;
  items: Array<{id: string; label: string; content: ReactNode}>;
  selectedKey?: string;
  onSelectionChange?: (key: string) => void;
}

export function Tabs({label, items, onSelectionChange, ...props}: TabsProps) {
  return (
    <AriaTabs {...props} onSelectionChange={(key) => onSelectionChange?.(String(key))} className="hhc-tabs">
      <TabList aria-label={label} className="hhc-tabs__list">
        {items.map((item) => <Tab id={item.id} key={item.id} className="hhc-tabs__tab">{item.label}</Tab>)}
      </TabList>
      {items.map((item) => <TabPanel id={item.id} key={item.id} className="hhc-tabs__panel">{item.content}</TabPanel>)}
    </AriaTabs>
  );
}

export interface FilterChipItem {
  id: string;
  label: string;
  isDisabled?: boolean;
}

export interface FilterChipGroupProps {
  label: string;
  items: FilterChipItem[];
  selectedKey: string;
  onSelectionChange: (key: string) => void;
  className?: string;
}

export function FilterChipGroup({label, items, selectedKey, onSelectionChange, className}: FilterChipGroupProps) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={['hhc-filter-chips', className].filter(Boolean).join(' ')}
      onKeyDown={(event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
        const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (currentIndex < 0 || buttons.length === 0) return;
        event.preventDefault();
        const nextIndex = event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
        buttons[nextIndex]?.focus();
      }}
    >
      {items.map((item) => {
        const selected = item.id === selectedKey;
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.isDisabled}
            aria-pressed={selected}
            data-selected={selected || undefined}
            className="hhc-filter-chip"
            onClick={() => {
              if (!selected) onSelectionChange(item.id);
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

export interface OTPProps extends Omit<OTPInputProps, 'render' | 'children'> {
  label: string;
}

export function OTP({label, maxLength = 6, ...props}: OTPProps) {
  return (
    <div className="hhc-otp">
      <span id="hhc-otp-label" className="hhc-otp__label">{label}</span>
      <OTPInput
        {...props}
        maxLength={maxLength}
        aria-labelledby="hhc-otp-label"
        render={({slots}) => (
          <div className="hhc-otp__slots">
            {slots.map((slot, index) => (
              <span className={`hhc-otp__slot ${slot.isActive ? 'is-active' : ''}`} data-slot="input-otp-slot" key={index}>
                {slot.char}
                {slot.hasFakeCaret ? <span className="hhc-otp__caret" /> : null}
              </span>
            ))}
          </div>
        )}
      />
    </div>
  );
}
