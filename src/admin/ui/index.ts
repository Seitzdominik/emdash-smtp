/**
 * Gemeinsame Admin-Bausteine (Pilot im Mail-Plugin, UI-Leitfaden §10 und § 11). Hängt nur von React ab, nicht vom Plugin.
 */
export { Icon, isIconName, type IconName } from "./icons";
export { Button, buttonClass, BUTTON_VARIANTS, type ButtonProps, type ButtonVariant, type LinkButtonProps } from "./button";
export { CopyButton, copyText, IconPicker, LabeledField, MenuButton, Popover, SaveStatus, Segmented, Switch, Toolbar, type MenuItem, type PickItem, type ToolbarButton } from "./controls";
export { AdminShell, Chip, DISCARD_QUESTION, PageHeader, SectionHead, splitHeaderActions, useGuard, type ChipTone, type Crumb, type HeaderAction, type NavigateInfo, type NavItem } from "./shell";
export { Card, MainAside } from "./layout";
export { InfoButton } from "./info";
export { ConfirmDialog, confirmRunner, confirmWordMatches, useConfirm, type ConfirmDialogProps, type ConfirmOptions } from "./confirm";
export { ListCard, ListEmpty, ListGroup, ListGroupStack, ListRow, ListSubgroup, type RowColumns, type RowHint } from "./list";
export { filterChipText, ListToolbar, readListState, useListHash, writeListState, type FilterDef, type FilterOption, type FilterState, type ListSpec, type ListState, type SortDef } from "./toolbar";
export { ActionList, ActionRow, Progress, sortByTone, TONE_LABEL, type ActionRowProps, type ActionTone } from "./actions";
export { BarChart, Shortcuts, StatGrid, statGridClass, StatusList, type BarDatum, type Shortcut, type Stat, type StatusItem, type Tone } from "./dashboard";
export { TabBar, tabId, tabPanelId, type TabItem } from "./tabs";
export { UI_CSS } from "./styles";
