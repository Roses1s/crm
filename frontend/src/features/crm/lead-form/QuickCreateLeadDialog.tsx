import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { Modal } from "@/shared/ui/modal";

import { ApiError } from "@/shared/api/client";
import { useCreateLead, useCustomersByInn, useStages } from "@/shared/api/hooks";

const inputCls =
  "w-full rounded-[4px] border border-odoo-border bg-odoo-surface px-2 py-1.5 text-[13px] text-odoo-text placeholder:text-odoo-text-light outline-none transition-colors hover:border-odoo-border focus:border-odoo-focus";
const labelCls = "mb-1 block text-[12px] font-medium text-odoo-text";

const emptyForm = { name: "", inn: "", logist_contact: "", logist_phone: "" };
type QuickForm = typeof emptyForm;

/**
 * Быстрое создание лида по кнопке «Новый»: четыре обязательных поля
 * вместо полной карточки. Продавцом бэкенд сам ставит того, кто создаёт
 * (`services.leads.create_lead`), поэтому поля продавца на форме нет.
 * Этап — первый на собственной доске создателя: лид всегда появляется у
 * автора, даже если администратор в этот момент смотрит чужую доску.
 */
export function QuickCreateLeadDialog({
  onClose,
  newView = false,
}: {
  onClose: () => void;
  newView?: boolean;
}) {
  const navigate = useNavigate();
  const { data: stages = [] } = useStages();
  const createLead = useCreateLead();
  const [form, setForm] = useState<QuickForm>(emptyForm);
  const [error, setError] = useState("");
  const formInputClass = `${inputCls}${newView ? " nv-input" : ""}`;
  const formLabelClass = `${labelCls}${newView ? " nv-field__label" : ""}`;

  // Предупреждение о дубле ИНН не блокирует создание, а только
  // предупреждает, если лид с таким ИНН уже есть. Видимость — как в
  // «Клиентах»: чужой активный лид отдаётся урезанным (название, ИНН,
  // ответственный).
  const { data: sameInn = [] } = useCustomersByInn(form.inn.trim());

  function set<K extends keyof QuickForm>(key: K, value: QuickForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function describe(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.status === 422)
        return "Проверьте ИНН: нужно 10 или 12 цифр с верной контрольной суммой";
      return err.message;
    }
    return "Не удалось создать лид";
  }

  function submit() {
    setError("");
    if (
      !form.name.trim() ||
      !form.inn.trim() ||
      !form.logist_contact.trim() ||
      !form.logist_phone.trim()
    ) {
      setError("Заполните все поля — они обязательны");
      return;
    }
    if (!stages[0]) {
      setError("На вашей доске нет ни одного этапа — сначала создайте этап");
      return;
    }
    createLead.mutate(
      {
        name: form.name.trim(),
        inn: form.inn.trim(),
        logist_contact: form.logist_contact.trim(),
        logist_phone: form.logist_phone.trim(),
        stage_id: stages[0].id,
      },
      {
        onSuccess: (created) => navigate(`/crm/leads/${created.id}`),
        onError: (err) => setError(describe(err)),
      },
    );
  }

  return (
    <Modal
      label="Новый лид"
      onClose={onClose}
      variant={newView ? "crm-new" : "default"}
      panelClassName={`w-full max-w-md${newView ? " crm-quick-create-modal" : ""}`}
    >
      <form
        className={`crm-quick-create w-full${newView ? " crm-quick-create--new" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h3 className="crm-quick-create__title text-[15px] font-semibold text-odoo-text">
          Новый лид
        </h3>
        <p className="crm-quick-create__intro mt-1 text-[13px] text-odoo-text-muted">
          Остальное — теги, приоритет, email, заявки — можно добавить на карточке сразу после
          создания.
        </p>

        <div className="mt-3 flex flex-col gap-3">
          <label>
            <span className={formLabelClass}>Название компании</span>
            <input
              autoFocus
              required
              className={formInputClass}
              placeholder="например, ООО «Ромашка»"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
            />
          </label>
          <label>
            <span className={formLabelClass}>ИНН</span>
            <input
              required
              inputMode="numeric"
              className={formInputClass}
              placeholder="10 или 12 цифр"
              value={form.inn}
              onChange={(e) => set("inn", e.target.value)}
            />
          </label>

          {sameInn.length > 0 && (
            <p
              role="alert"
              className={`crm-quick-create__duplicate rounded-[4px] bg-odoo-tag-yellow-bg px-2.5 py-2 text-[12px] leading-5 text-odoo-tag-yellow-text${newView ? " nv-alert nv-alert--warning" : ""}`}
            >
              Лид с таким ИНН уже есть: «{sameInn[0].name}»
              {sameInn[0].assigned_to_name
                ? `, ответственный — ${sameInn[0].assigned_to_name}`
                : ""}
              . Можно продолжить — это просто предупреждение.
            </p>
          )}

          <label>
            <span className={formLabelClass}>Контакт логиста</span>
            <input
              required
              className={formInputClass}
              placeholder="Фамилия Имя"
              value={form.logist_contact}
              onChange={(e) => set("logist_contact", e.target.value)}
            />
          </label>
          <label>
            <span className={formLabelClass}>Телефон логиста</span>
            <input
              required
              className={formInputClass}
              placeholder="+7 900 000-00-00"
              value={form.logist_phone}
              onChange={(e) => set("logist_phone", e.target.value)}
            />
          </label>
        </div>

        {error && (
          <p
            role="alert"
            className={`crm-quick-create__error mt-3 text-[13px] text-odoo-danger${newView ? " nv-alert nv-alert--danger" : ""}`}
          >
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className={`crm-quick-create__cancel h-8 rounded-[4px] border border-odoo-border px-3 text-sm text-odoo-text hover:bg-odoo-bg${newView ? " nv-button" : ""}`}
            data-nv-variant={newView ? "secondary" : undefined}
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={createLead.isPending}
            className={`crm-quick-create__submit h-8 rounded-[4px] bg-odoo-primary px-3 text-sm font-medium text-white transition-colors hover:bg-odoo-primary-hover disabled:opacity-60${newView ? " nv-button" : ""}`}
            data-nv-variant={newView ? "primary" : undefined}
            data-nv-state={createLead.isPending ? "pending" : undefined}
          >
            {createLead.isPending ? "Создаём…" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
