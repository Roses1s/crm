"""Заполняет только изолированную базу данными для Playwright/Chromium."""

from __future__ import annotations

import asyncio
import os
from decimal import Decimal

from sqlalchemy import func, select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.crm import Lead, LossReason, Stage, Tag
from app.models.shipment import Shipment, ShipmentStatus
from app.models.user import Role, User

EMAIL = "playwright@crmdetroid.ru"
PASSWORD = "BrowserTest123!"
MANAGER_EMAIL = "playwright-manager@crmdetroid.ru"
COLLEAGUE_EMAIL = "playwright-colleague@crmdetroid.ru"
LEAD_COUNT = 161
FIRST_STAGE_COUNT = 21


async def seed() -> None:
    if os.environ.get("PLAYWRIGHT_TEST_DATABASE") != "1":
        raise SystemExit("Отказ: для тестовых данных задайте PLAYWRIGHT_TEST_DATABASE=1")
    if settings.is_production or "test" not in settings.plain_dsn.lower():
        raise SystemExit("Отказ: адрес базы должен содержать test, production запрещён")

    async with SessionLocal() as session:
        existing = int((await session.execute(select(func.count()).select_from(User))).scalar_one())
        if existing:
            raise SystemExit("Отказ: база не пустая; скрипт ничего не удаляет и не перезаписывает")

        admin = User(
            email=EMAIL,
            hashed_password=hash_password(PASSWORD),
            first_name="Браузер",
            last_name="Тест",
            role=Role.admin,
        )
        manager = User(
            email=MANAGER_EMAIL,
            hashed_password=hash_password(PASSWORD),
            first_name="Анна",
            last_name="Менеджер",
            role=Role.manager,
        )
        colleague = User(
            email=COLLEAGUE_EMAIL,
            hashed_password=hash_password(PASSWORD),
            first_name="Ирина",
            last_name="Коллега",
            role=Role.manager,
        )
        session.add_all([admin, manager, colleague])
        await session.flush()

        first = Stage(name="Новый", sequence=1, color="blue", owner_id=admin.id)
        second = Stage(name="Переговоры", sequence=2, color="green", owner_id=admin.id)
        manager_stage = Stage(
            name="Этап менеджера", sequence=1, color="purple", owner_id=manager.id
        )
        colleague_stage = Stage(
            name="Этап коллеги", sequence=1, color="orange", owner_id=colleague.id
        )
        session.add_all([first, second, manager_stage, colleague_stage])
        await session.flush()

        visible_tag = Tag(name="Браузерный тег", color="#3B82F6")
        visible_tag_two = Tag(name="Тестовый тег номер два", color="#10B981")
        visible_tag_three = Tag(name="Тестовый тег номер три", color="#F59E0B")
        visible_tag_four = Tag(name="Тестовый тег номер четыре", color="#8B5CF6")
        secret_tag = Tag(name="СЕКРЕТНЫЙ ТЕГ", color="#EF4444")
        manager_loss = LossReason(name="Отказ — менеджер")
        colleague_loss = LossReason(name="Отказ — коллега")
        session.add_all(
            [
                visible_tag,
                visible_tag_two,
                visible_tag_three,
                visible_tag_four,
                secret_tag,
                manager_loss,
                colleague_loss,
            ]
        )
        await session.flush()

        leads = [
            Lead(
                name=f"Тестовый клиент {number:03d}",
                inn=f"770{number:07d}",
                stage_id=first.id if number <= FIRST_STAGE_COUNT else second.id,
                assigned_to_id=admin.id,
                priority=number % 4,
            )
            for number in range(1, LEAD_COUNT + 1)
        ]
        session.add_all(leads)
        await session.flush()

        # Данные для реальной проверки видимости в CRM-клиентах. Записи не
        # связаны с заявками и не меняют объём существующих shipment-сценариев.
        own_active = Lead(
            name="Проверка доступа — своя активная",
            inn="7800000001",
            logist_contact="КОНТАКТ СВОЕГО ЛИДА",
            logist_phone="+7 900 100-00-01",
            logist_email="own-contact@crmdetroid.ru",
            priority=2,
            stage_id=manager_stage.id,
            assigned_to_id=manager.id,
        )
        foreign_active = Lead(
            name="Проверка доступа — чужая активная",
            inn="7800000002",
            logist_contact="СЕКРЕТНЫЙ КОНТАКТ ЧУЖОГО ЛИДА",
            logist_phone="+7 900 200-00-02",
            logist_email="secret-foreign@crmdetroid.ru",
            priority=3,
            stage_id=colleague_stage.id,
            assigned_to_id=colleague.id,
        )
        own_lost = Lead(
            name="Проверка доступа — свой проигрыш",
            inn="7800000003",
            logist_contact="КОНТАКТ ПРОИГРАННОГО ЛИДА",
            logist_phone="+7 900 300-00-03",
            logist_email="own-lost@crmdetroid.ru",
            priority=1,
            is_archived=True,
            loss_reason_id=manager_loss.id,
            stage_id=manager_stage.id,
            assigned_to_id=manager.id,
        )
        foreign_lost = Lead(
            name="Проверка доступа — чужой проигрыш",
            inn="7800000004",
            logist_contact="КОНТАКТ ЧУЖОГО ПРОИГРЫША",
            logist_phone="+7 900 400-00-04",
            logist_email="foreign-lost@crmdetroid.ru",
            priority=3,
            is_archived=True,
            loss_reason_id=colleague_loss.id,
            stage_id=colleague_stage.id,
            assigned_to_id=colleague.id,
        )
        unassigned = Lead(
            name="Проверка доступа — без назначения",
            inn="7800000005",
            logist_contact="СЕКРЕТНЫЙ КОНТАКТ БЕЗ НАЗНАЧЕНИЯ",
            logist_phone="+7 900 500-00-05",
            logist_email="unassigned-secret@crmdetroid.ru",
            priority=2,
            stage_id=colleague_stage.id,
            assigned_to_id=None,
        )
        matrix_long_name = Lead(
            name=(
                "Матрица длинная: ООО «Транспортная компания для проверки длинных названий, "
                "адаптивной вёрстки, переносов и отсутствия горизонтального расширения страницы»"
            ),
            inn="7812345601",
            logist_contact="Контакт матричного клиента",
            logist_phone="+7 900 600-00-06",
            logist_email="matrix@crmdetroid.ru",
            priority=3,
            stage_id=manager_stage.id,
            assigned_to_id=manager.id,
        )
        matrix_lost = Lead(
            name="Матрица — проигранный клиент",
            inn="7812345602",
            priority=1,
            is_archived=True,
            loss_reason_id=manager_loss.id,
            stage_id=manager_stage.id,
            assigned_to_id=manager.id,
        )
        browser_customers = [
            own_active,
            foreign_active,
            own_lost,
            foreign_lost,
            unassigned,
            matrix_long_name,
            matrix_lost,
        ]
        session.add_all(browser_customers)
        multiple_visible_tags = [visible_tag, visible_tag_two, visible_tag_three, visible_tag_four]
        own_active.tags = list(multiple_visible_tags)
        own_lost.tags = [visible_tag]
        foreign_active.tags = [secret_tag]
        foreign_lost.tags = [secret_tag]
        matrix_long_name.tags = list(multiple_visible_tags)
        matrix_lost.tags = [visible_tag]
        await session.flush()

        session.add_all(
            Shipment(
                number=f"PW-{number:03d}",
                lead_id=lead.id,
                status=ShipmentStatus.new,
                loading_cities=["Москва"],
                unloading_cities=["Санкт-Петербург"],
                # Первая страница списка содержит отрицательную маржу,
                # положительную маржу и null для браузерных регрессий.
                customer_price=(
                    Decimal("600.00")
                    if number == LEAD_COUNT
                    else None
                    if number == LEAD_COUNT - 2
                    else Decimal("1000.00")
                ),
                carrier_price=Decimal("700.00"),
            )
            for number, lead in enumerate(leads, start=1)
        )
        await session.commit()

    print(
        f"Созданы три браузерных пользователя, {LEAD_COUNT} лидов/заявок "
        f"и {len(browser_customers)} клиентов для проверки видимости и раскладки"
    )


if __name__ == "__main__":
    asyncio.run(seed())
