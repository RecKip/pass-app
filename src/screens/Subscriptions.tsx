import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { Icon } from '../icons';
import { href } from '../router';
import { Badge, Empty, Header, ItemTile, Segmented } from '../ui';
import type { Item, SubStatus } from '../types';
import { daysUntil, dueReminders, money, monthly, nextRenewal, priceText, STATUS_LABEL, subscriptions, totals, upcoming, whenText } from '../subscriptions';
import { fmtDate } from '../utils';

const STATUS_TONE: Record<SubStatus, 'good' | 'accent' | 'muted' | 'bad'> = { active: 'good', trial: 'accent', paused: 'muted', cancelled: 'muted' };

export function StatusBadge({ s }: { s?: SubStatus }) {
  const v = s ?? 'active';
  return <Badge tone={STATUS_TONE[v]}>{STATUS_LABEL[v]}</Badge>;
}

/** Small summary on the vault home: monthly spend and the next renewal. Hidden when you have no subscriptions. */
export function SubsCard() {
  const { data } = useStore();
  const subs = subscriptions(data);
  const t = totals(data);
  const due = dueReminders(data);
  const next = upcoming(data, 365)[0];
  if (!subs.length) return null;
  return (
    <a className={`banner subs ${due.length ? 'due' : ''}`} href={href('subscriptions')}>
      <span className="banner-icon">
        <Icon name="repeat" size={20} />
      </span>
      <span className="row-main">
        <span className="row-title">
          {due.length
            ? `${due[0].item.title} renews ${whenText(daysUntil(due[0].date))}${due.length > 1 ? ` (+${due.length - 1} more)` : ''}`
            : t.length
              ? `Subscriptions: ${t.map(([c, v]) => money(v.monthly, c)).join(' + ')} a month`
              : `${subs.length} subscription${subs.length === 1 ? '' : 's'}`}
        </span>
        <span className="row-sub">
          {due.length
            ? `${priceText(due[0].item)}${due[0].item.autoRenew === false ? ' · won’t renew automatically' : ''}`
            : next
              ? `Next: ${next.item.title} ${whenText(daysUntil(next.date))}`
              : `${subs.length} tracked`}
        </span>
      </span>
      <Icon name="chevR" size={18} />
    </a>
  );
}

type Sort = 'renewal' | 'cost' | 'name';

export function Subscriptions() {
  const { data } = useStore();
  const [sort, setSort] = useState<Sort>('renewal');
  const subs = subscriptions(data);
  const t = totals(data);
  const soon = upcoming(data, 30);
  const groups = useMemo(() => {
    const by = (a: Item, b: Item) => {
      if (sort === 'name') return a.title.localeCompare(b.title);
      if (sort === 'cost') return monthly(b) - monthly(a);
      return (nextRenewal(a)?.getTime() ?? Infinity) - (nextRenewal(b)?.getTime() ?? Infinity);
    };
    const live = subs.filter((i) => i.subStatus !== 'paused' && i.subStatus !== 'cancelled').sort(by);
    const paused = subs.filter((i) => i.subStatus === 'paused').sort(by);
    const cancelled = subs.filter((i) => i.subStatus === 'cancelled').sort(by);
    return [
      { title: 'Active', items: live },
      { title: 'Paused', items: paused },
      { title: 'Cancelled', items: cancelled },
    ].filter((g) => g.items.length);
  }, [subs, sort]);

  const row = (i: Item) => {
    const d = nextRenewal(i);
    const days = d ? daysUntil(d) : null;
    const live = i.subStatus !== 'paused' && i.subStatus !== 'cancelled';
    return (
      <a key={i.id} className="row item-row" href={href(`item?id=${i.id}&back=subscriptions`)}>
        <ItemTile item={i} />
        <span className="row-main">
          <span className="row-title">
            {i.title}
            {i.plan ? <span className="muted" style={{ fontWeight: 400 }}> · {i.plan}</span> : null}
          </span>
          <span className="row-sub">{live && d ? `Renews ${fmtDate(d.getTime())}` : i.subStatus === 'cancelled' ? 'Cancelled' : i.subStatus === 'paused' ? 'Paused' : 'No renewal date'}</span>
        </span>
        <span className="sub-price">
          <span className="num">{i.amount != null ? money(i.amount, i.currency) : '–'}</span>
          {live && days != null && days <= 7 ? <span className={`small ${days <= 3 ? 'warn-text' : 'muted'}`}>{whenText(days)}</span> : <span className="small muted">{i.cycle === 'yearly' ? 'yearly' : i.cycle === 'quarterly' ? '3-monthly' : i.cycle === 'weekly' ? 'weekly' : 'monthly'}</span>}
        </span>
      </a>
    );
  };

  return (
    <div className="page narrow">
      <Header
        big
        title="Subscriptions"
        right={
          <a className="btn primary small-btn" href={href('edit?type=subscription')}>
            <Icon name="plus" size={18} stroke={2.2} /> Add
          </a>
        }
      />
      {subs.length === 0 ? (
        <Empty
          icon="repeat"
          title="Track what you pay for"
          text="Add Netflix, Spotify, Microsoft 365, Salesforce licences, hosting… with the price, billing cycle and renewal date. PassKey Vault totals them up and reminds you before each renewal."
          action={
            <a className="btn primary" href={href('edit?type=subscription')}>
              Add a subscription
            </a>
          }
        />
      ) : (
        <>
          <div className="spend-grid">
            {t.length ? (
              t.map(([cur, v]) => (
                <div className="card spend" key={cur}>
                  <span className="spend-l">Per month{t.length > 1 ? ` · ${cur}` : ''}</span>
                  <span className="spend-n">{money(v.monthly, cur)}</span>
                  <span className="spend-s">
                    {money(v.yearly, cur)} a year · {v.count} subscription{v.count === 1 ? '' : 's'}
                  </span>
                </div>
              ))
            ) : (
              <div className="card spend">
                <span className="spend-l">Per month</span>
                <span className="spend-n">–</span>
                <span className="spend-s">Add prices to see your totals</span>
              </div>
            )}
          </div>
          {t.length > 1 && <p className="muted small" style={{ margin: '-6px 4px 0' }}>Totals are kept per currency, without converting.</p>}

          <section className="section">
            <h2 className="label">Next 30 days</h2>
            {soon.length ? (
              <div className="card list">
                {soon.map(({ item, date }) => {
                  const days = daysUntil(date);
                  return (
                    <a key={item.id} className="row item-row" href={href(`item?id=${item.id}&back=subscriptions`)}>
                      <span className={`cal ${days <= 3 ? 'soon' : ''}`} aria-hidden="true">
                        <span className="cal-m">{date.toLocaleDateString(undefined, { month: 'short' })}</span>
                        <span className="cal-d">{date.getDate()}</span>
                      </span>
                      <span className="row-main">
                        <span className="row-title">{item.title}</span>
                        <span className="row-sub">
                          {whenText(days)}
                          {item.autoRenew === false ? ' · ends unless you renew' : ''}
                          {item.subStatus === 'trial' ? ' · trial ends' : ''}
                        </span>
                      </span>
                      <span className="num">{item.amount != null ? money(item.amount, item.currency) : ''}</span>
                    </a>
                  );
                })}
              </div>
            ) : (
              <p className="muted small" style={{ margin: '0 4px' }}>
                Nothing renews in the next 30 days.
              </p>
            )}
          </section>

          <div className="row-between" style={{ padding: '0 4px' }}>
            <h2 className="label" style={{ margin: 0 }}>
              All subscriptions
            </h2>
            <div style={{ width: 230 }}>
              <Segmented
                label="Sort by"
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'renewal', label: 'Date' },
                  { value: 'cost', label: 'Cost' },
                  { value: 'name', label: 'Name' },
                ]}
              />
            </div>
          </div>
          {groups.map((g) => (
            <section className="section" key={g.title}>
              {groups.length > 1 && <h2 className="label">{g.title}</h2>}
              <div className="card list">{g.items.map(row)}</div>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
