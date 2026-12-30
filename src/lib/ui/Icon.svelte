<script lang="ts" module>
  import type { Component } from 'svelte';
  import {
    ArrowLeft, ArrowRight, ArrowUpRight, BellRing, Bot, BookOpen, CandlestickChart, ChartArea, ChartColumn, ChartLine, ChartNoAxesColumn, ChartPie, Check, ChevronDown, ChevronRight, ChevronUp, CircleQuestionMark, Clock, CornerDownLeft,
    Download, Ellipsis, Eye, EyeOff, FileText, Folder, Gauge, Globe, House, Info, KeyRound, Languages, LayoutGrid, LayoutPanelLeft, Link, List, Lock, Mail, MessageCircle, Moon, Newspaper, Plus, Printer, RefreshCw, RotateCcw, Rows3, Search, Send,
    Settings, ShieldCheck, Square, Star, Sun, Target, Trash2, TrendingUp, TriangleAlert, Upload, Wallet, Waves, X, SlidersHorizontal, Calculator, Database, UserRound,
  } from '@lucide/svelte';

  const M: Record<string, Component<any>> = {
    languages: Languages, more: Ellipsis, home: House, list: List, link: Link, upload: Upload, report: FileText, gear: Settings, sun: Sun, moon: Moon, refresh: RefreshCw, search: Search, trash: Trash2, check: Check, alert: TriangleAlert,
    info: Info, x: X, back: ArrowLeft, arrow: ArrowRight, chev: ChevronRight, down: ChevronDown, up: ChevronUp, layout: LayoutPanelLeft, file: FileText, print: Printer, folder: Folder, download: Download, help: CircleQuestionMark, shield: ShieldCheck,
    candle: CandlestickChart, curve: Waves, area: ChartArea, analysis: ChartPie, plan: Target, line: ChartLine, bars: ChartNoAxesColumn, external: ArrowUpRight, send: Send, mail: Mail, plus: Plus, eye: Eye, eyeoff: EyeOff, lock: Lock, wallet: Wallet,
    star: Star, starfill: Star, news: Newspaper, globe: Globe, grid: LayoutGrid, rows: Rows3, clock: Clock, guide: BookOpen, chat: MessageCircle, bot: Bot, stop: Square, enter: CornerDownLeft, bell: BellRing, key: KeyRound, risk: Gauge, reset: RotateCcw,
    trend: TrendingUp, tune: SlidersHorizontal, calc: Calculator, data: Database, user: UserRound, columns: ChartColumn, sparkle: MessageCircle,
  };
</script>

<script lang="ts">
  let { name, size = 18, stroke = 1.6 }: { name: string; size?: number; stroke?: number } = $props();
  const I = $derived(M[name]);
</script>

{#if I}<I {size} strokeWidth={stroke} fill={name === 'starfill' || name === 'stop' ? 'currentColor' : 'none'} aria-hidden="true" style="flex:none" />{/if}
