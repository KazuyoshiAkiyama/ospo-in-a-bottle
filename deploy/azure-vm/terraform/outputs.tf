# SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
# SPDX-License-Identifier: Apache-2.0
output "public_ip" {
  description = "VM の静的パブリック IP。"
  value       = azurerm_public_ip.app.ip_address
}

output "vm_name" {
  description = "仮想マシン名。"
  value       = azurerm_linux_virtual_machine.app.name
}

output "resource_group" {
  description = "リソースグループ名。"
  value       = azurerm_resource_group.main.name
}

output "storage_account_name" {
  description = "バックアップと年度アーカイブのストレージアカウント名。"
  value       = azurerm_storage_account.main.name
}

output "managed_identity_client_id" {
  description = "VM のユーザー割り当てマネージド ID。AZURE_CLIENT_ID に入れます。"
  value       = azurerm_user_assigned_identity.vm.client_id
}

output "retention_days" {
  description = "年度アーカイブの不変期間（日）。定義は retention.tf だけです。"
  value       = local.retention_days
}
