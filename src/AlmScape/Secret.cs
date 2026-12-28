using System.Security.Cryptography;
using System.Text;

namespace AlmScape;

/// <summary>Keys of weather sources, kept in the settings so that only this Windows user can read them.</summary>
internal static class Secret
{
    public static string Hide(string plain) => plain.Length == 0
        ? ""
        : Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(plain), null, DataProtectionScope.CurrentUser));

    /// <summary>Empty when the value was made by someone else or elsewhere.</summary>
    public static string Reveal(string hidden)
    {
        try
        {
            return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(hidden), null, DataProtectionScope.CurrentUser));
        }
        catch (Exception error) when (error is CryptographicException or FormatException)
        {
            return "";
        }
    }
}
