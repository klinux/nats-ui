import { Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  Database,
  Gauge,
  Home,
  MessageSquare,
  Network,
  Package,
  Settings,
  GitBranch,
  Users,
  Monitor,
} from 'lucide-react';

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '../ui/breadcrumb';
import { Separator } from '../ui/separator';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from '../ui/sidebar';
import { NavMain, type NavItem } from './nav-main';
import { NavUser } from './nav-user';
import { useNats } from '../../hooks/useNats';
import { CommandPalette } from '../command-palette/CommandPalette';
import { NatsIcon } from '../ui/nats-icon';

const navItems: NavItem[] = [
  { title: 'Dashboard', path: '/', icon: Home },
  { title: 'Messages', path: '/messages', icon: MessageSquare },
  { title: 'Streams', path: '/streams', icon: GitBranch },
  { title: 'Consumers', path: '/consumers', icon: Users },
  { title: 'KV Store', path: '/kv-store', icon: Database },
  { title: 'Object Store', path: '/object-store', icon: Package },
];

const systemItems: NavItem[] = [
  { title: 'Monitoring', path: '/monitoring', icon: Monitor },
  { title: 'Cluster', path: '/cluster', icon: Network },
  { title: 'System Events', path: '/system-events', icon: Activity },
  { title: 'Benchmark', path: '/benchmark', icon: Gauge },
  { title: 'Settings', path: '/settings', icon: Settings },
];

const getStatusColor = (status: string) => {
  switch (status) {
    case 'connected':
      return 'bg-state-ok';
    case 'connecting':
      return 'bg-state-warn';
    case 'error':
      return 'bg-state-crit';
    default:
      return 'bg-muted-foreground';
  }
};

const getStatusText = (status: string) => {
  switch (status) {
    case 'connected':
      return 'Connected';
    case 'connecting':
      return 'Connecting...';
    case 'error':
      return 'Error';
    default:
      return 'Disconnected';
  }
};

const allItems = [...navItems, ...systemItems];

export function MainLayout() {
  const location = useLocation();
  const { status, username } = useNats();

  const currentPage =
    allItems.find((item) => item.path === location.pathname)?.title || 'NATS UI';

  return (
    <SidebarProvider defaultOpen={document.cookie.includes('sidebar_state=true')}>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <div className="cursor-default">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg">
                    <NatsIcon className="size-8 rounded-lg" />
                  </div>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">NATS UI</span>
                    <span className="truncate text-xs flex items-center gap-1.5">
                      <span
                        className={`inline-block h-1.5 w-1.5 rounded-full ${getStatusColor(status)}`}
                      />
                      {getStatusText(status)}
                    </span>
                  </div>
                </div>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <NavMain items={navItems} label="JetStream" />
          <NavMain items={systemItems} label="System" />
        </SidebarContent>

        <SidebarFooter>
          <NavUser username={username || 'admin'} />
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b">
          <div className="flex items-center gap-2 px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator
              orientation="vertical"
              className="mr-2 data-[orientation=vertical]:h-4"
            />
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem className="text-muted-foreground">NATS UI</BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>{currentPage}</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-8 px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </SidebarInset>
      <CommandPalette />
    </SidebarProvider>
  );
}
