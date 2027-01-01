using AlmScape;
using AlmScape.Tests;

// Never loads or saves, so the settings of whoever runs it stay as they are. The log goes aside too.
Log.FilePath = Path.Combine(Path.GetTempPath(), "almscape-tests", "host.log");
// The list of views lies where the app unpacks it, which a clean machine has not done yet.
if (!Directory.Exists(WebAssets.Folder)) WebAssets.Extract();
var all = Views.All.Select(view => view.Id).ToArray();
var noon = new DateTime(2026, 12, 31, 12, 30, 0);
var failed = 0;

Settings Hourly(string view, params string[] favourites) => new() { Rotation = "hour", View = view, Favourites = [.. favourites] };

void Check(string what, bool holds)
{
    Console.WriteLine($"{(holds ? "ok" : "FAILED")}: {what}");
    if (!holds) failed++;
}

var off = new Settings { View = all[1] };
Check("switched off, nothing moves", !off.Rotate(noon) && !off.Rotate(noon.AddDays(2)) && off.View == all[1]);

var hourly = Hourly(all[0]);
Check("the view shown when it is switched on has its turn first", hourly.Rotate(noon) && hourly.View == all[0]);
Check("nothing happens within the hour", !hourly.Rotate(noon.AddMinutes(29)) && hourly.View == all[0]);
Check("the next hour brings the next view", hourly.Rotate(noon.AddMinutes(30)) && hourly.View == all[1]);
hourly.View = all[5];
Check("a view picked by hand stays until the hour is over", !hourly.Rotate(noon.AddMinutes(45)) && hourly.View == all[5]);
Check("and the round goes on from it", hourly.Rotate(noon.AddHours(1.5)) && hourly.View == all[6]);
Check("hours asleep count as one step", hourly.Rotate(noon.AddHours(9)) && hourly.View == all[7]);

hourly.Rotation = "day";
Check("a changed interval starts anew", hourly.Rotate(noon.AddHours(9)) && hourly.View == all[7]);
Check("a new day, and here a new year, brings the next view", hourly.Rotate(noon.AddHours(12)) && hourly.View == all[8]);
hourly.Rotation = "off";
Check("switching it off keeps the view", hourly.Rotate(noon.AddDays(3)) && hourly.View == all[8] && !hourly.Rotate(noon.AddDays(4)));

var last = Hourly(all[^1]);
last.Rotate(noon);
Check("after the last comes the first", last.Rotate(noon.AddHours(1)) && last.View == all[0]);

var starred = Hourly(all[3], all[2], all[4]);
starred.Rotate(noon);
starred.Rotate(noon.AddHours(1));
Check("only the starred ones are shown", starred.View == all[4]);
starred.Rotate(noon.AddHours(2));
Check("round and round", starred.View == all[2]);

var single = Hourly(all[2], all[2]);
single.Rotate(noon);
Check("a single starred one stays", single.Rotate(noon.AddHours(1)) && single.View == all[2]);

ReportChecks.Run(Check);
WarningChecks.Run(Check);

return failed;
