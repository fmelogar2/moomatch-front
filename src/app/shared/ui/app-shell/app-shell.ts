import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { AuthService } from '../../../core/auth.service';
import { FarmService } from '../../../core/farm.service';
import { LanguageService } from '../../../core/language.service';
import { ConfirmDialogHostComponent } from '../confirm-dialog/confirm-dialog-host';

interface NavItem {
  path: string;
  labelKey: string;
  icon: string;
  adminOnly?: boolean;
  platformOwnerOnly?: boolean;
  /** Highlight only on this exact URL (its child routes belong to other items). */
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { path: '/dashboard', labelKey: 'nav.dashboard', icon: 'dashboard' },
  { path: '/herds', labelKey: 'nav.herdManagement', icon: 'pets' },
  { path: '/cows', labelKey: 'nav.cows', icon: 'format_list_bulleted', exact: true },
  { path: '/cows/intake', labelKey: 'nav.cowIntake', icon: 'upload_file' },
  { path: '/recommendations/new', labelKey: 'nav.newRecommendation', icon: 'recommend' },
  { path: '/recommendations/history', labelKey: 'nav.recommendationHistory', icon: 'history' },
  { path: '/mating-outcomes', labelKey: 'nav.matingOutcomes', icon: 'child_care' },
  { path: '/herd-optimization', labelKey: 'nav.wholeHerdOptimization', icon: 'hub' },
  { path: '/program-config', labelKey: 'nav.programConfiguration', icon: 'tune', adminOnly: true },
  { path: '/users', labelKey: 'nav.userManagement', icon: 'group', adminOnly: true },
  { path: '/platform', labelKey: 'nav.platformAdmin', icon: 'admin_panel_settings', platformOwnerOnly: true },
];

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, TranslocoModule, ConfirmDialogHostComponent],
  templateUrl: './app-shell.html',
})
export class AppShellComponent {
  private readonly auth = inject(AuthService);
  private readonly farmService = inject(FarmService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);

  readonly profile = this.auth.profile;
  readonly farm = this.farmService.farm;
  readonly navItems = NAV_ITEMS;

  get visibleNavItems(): NavItem[] {
    const isAdmin = this.profile()?.role === 'FARM_ADMIN';
    const isPlatformOwner = this.profile()?.platformOwner === true;
    return this.navItems.filter(
      (item) => (!item.adminOnly || isAdmin) && (!item.platformOwnerOnly || isPlatformOwner),
    );
  }

  get currentLang(): string {
    return this.language.current;
  }

  setLanguage(lang: string): void {
    this.language.setLanguage(lang);
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/login');
  }
}
