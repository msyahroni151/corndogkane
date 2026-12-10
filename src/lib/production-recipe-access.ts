export function canDeleteProductionRecipe(user: { email: string }) {
  return user.email.trim().toLowerCase() === "msyahroni151@gmail.com";
}
