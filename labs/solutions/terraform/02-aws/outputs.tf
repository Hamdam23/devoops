output "instance_id" {
  value = aws_instance.api.id
}

output "public_ip" {
  value = aws_instance.api.public_ip
}

output "db_address" {
  value = aws_db_instance.orders.address
}

output "db_secret_arn" {
  description = "Where the database password is. The value itself never appears in outputs."
  value       = aws_db_instance.orders.master_user_secret[0].secret_arn
}
