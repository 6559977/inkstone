import { useRef, useState } from 'react';
import { LogOut, Shield, UserRound } from 'lucide-react';
import { fullTime } from '../../lib/time';
import { Avatar, Badge, Button } from '../../components/primitives';
import { SettingRow } from '../../components/form';
import { confirm } from '../../components/overlay';
import { useSession } from '../../store/session';
import { LoginBackgroundSetting } from './LoginBackgroundSetting';
import { t } from "../../lib/i18n";
export function AboutSettings() {
    const user = useSession((s) => s.user);
    const site = useSession((s) => s.site);
    const logout = useSession((s) => s.logout);
    const loggingOutRef = useRef(false);
    const [loggingOut, setLoggingOut] = useState(false);
    const exit = async () => {
        if (loggingOutRef.current)
            return;
        loggingOutRef.current = true;
        setLoggingOut(true);
        try {
            const ok = await confirm({
                title: t("common.log_out"),
                description: t("settings.the_local_cache_will_be_cleared_and_the_cloud_data_will_not_be_affected"),
                confirmLabel: t("common.exit"),
            });
            if (ok)
                await logout();
        }
        finally {
            loggingOutRef.current = false;
            setLoggingOut(false);
        }
    };
    return (<div className="space-y-6">
      <section>
        <div className="flex items-center gap-3 rounded-[var(--r-lg)] border border-[var(--border-subtle)] bg-[var(--bg-base)] p-4">
          <Avatar src={user?.avatarUrl} name={user?.name ?? '?'} size={44}/>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                {user?.name}
              </span>
              {user?.role === 'owner' && <Badge tone="accent">{t("common.owner")}</Badge>}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-tertiary)]">
              <UserRound size={11}/>@{user?.username.replace(/^[a-z]/, (initial) => initial.toUpperCase())}
            </div>
          </div>
          <Button size="sm" variant="ghost" icon={<LogOut size={13}/>} loading={loggingOut} disabled={loggingOut} onClick={() => void exit()}>{t("common.exit")}</Button>
        </div>
        {user && (<p className="mt-2 px-1 text-[11.5px] text-[var(--text-quaternary)]">{t("settings.joined")}{fullTime(user.createdAt)}
          </p>)}
      </section>

      <section>
        <h3 className="mb-1 text-[11px] font-semibold tracking-[0.06em] text-[var(--text-quaternary)]">{t("common.access_control")}</h3>

        <SettingRow title={t("settings.registration_status")} description={site?.registrationOpen
            ? t("settings.new_accounts_can_currently_register_with_a_username_and_password") : t("settings.only_existing_accounts_can_sign_in_new_accounts_are_rejected")}>
          <Badge tone={site?.registrationOpen ? 'warning' : 'success'}>
            {site?.registrationOpen ? t("common.open_registration") : t("settings.private_instance")}
          </Badge>
        </SettingRow>

        <div className="mt-3 flex items-start gap-2.5 rounded-[var(--r-md)] border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-3">
          <Shield size={14} className="mt-px shrink-0 text-[var(--text-tertiary)]"/>
          <div className="text-[11.5px] leading-relaxed text-[var(--text-tertiary)]">{t("settings.to_add_users_open_registration_under_settings_account_they_can_then_crea")}</div>
        </div>
      </section>

      {user?.role === 'owner' && <LoginBackgroundSetting/>}
    </div>);
}
