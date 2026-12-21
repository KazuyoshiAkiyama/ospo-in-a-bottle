# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
resource "azurerm_recovery_services_vault" "vm" {
  count               = var.enable_vm_backup ? 1 : 0
  name                = "rsv-${local.name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "Standard"
}

resource "azurerm_backup_policy_vm" "daily" {
  count               = var.enable_vm_backup ? 1 : 0
  name                = "daily-vm"
  resource_group_name = azurerm_resource_group.main.name
  recovery_vault_name = azurerm_recovery_services_vault.vm[0].name
  timezone            = "Tokyo Standard Time"

  backup {
    frequency = "Daily"
    time      = "02:00"
  }

  retention_daily {
    count = var.vm_backup_retention_days
  }
}

resource "azurerm_backup_protected_vm" "app" {
  count               = var.enable_vm_backup ? 1 : 0
  resource_group_name = azurerm_resource_group.main.name
  recovery_vault_name = azurerm_recovery_services_vault.vm[0].name
  source_vm_id        = azurerm_linux_virtual_machine.app.id
  backup_policy_id    = azurerm_backup_policy_vm.daily[0].id
}
