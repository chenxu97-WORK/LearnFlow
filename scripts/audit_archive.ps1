[CmdletBinding()]
param(
    [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot),
    [int]$StaleAfterDays = 30,
    [datetime]$AsOf = (Get-Date)
)

$ErrorActionPreference = 'Stop'
$archiveRoot = Join-Path $ProjectRoot '学习档案'
$statusPath = Join-Path $archiveRoot '当前状态.md'
$indexPath = Join-Path $archiveRoot '题目索引.tsv'
$batchRoot = Join-Path $archiveRoot '批次'
$sourceRoot = Join-Path $ProjectRoot 'tmp/pdfs'
$issues = [System.Collections.Generic.List[object]]::new()

function Add-Issue {
    param(
        [string]$Severity,
        [string]$Message
    )

    $issues.Add([pscustomobject]@{
        Severity = $Severity
        Message = $Message
    })
}

function Get-QuestionNumber {
    param([string]$Value)

    $match = [regex]::Match($Value, '^T0*(\d+)$')
    if (-not $match.Success) {
        return $null
    }

    return [int]$match.Groups[1].Value
}

function Test-LocalSourceCitation {
    param([string]$Citation)

    $sourceFiles = @(Get-ChildItem -LiteralPath $sourceRoot -File -ErrorAction SilentlyContinue)
    if ($sourceFiles.Count -eq 0) {
        return $false
    }

    $monthMatch = [regex]::Match($Citation, '(\d{1,2})月月考')
    if ($monthMatch.Success) {
        $monthName = "$($monthMatch.Groups[1].Value)月月考"
        return @($sourceFiles | Where-Object { $_.BaseName.Contains($monthName) }).Count -gt 0
    }

    $chapterMatch = [regex]::Match($Citation, '第\s*(\d+)\s*[-—–－~至到]\s*(\d+)\s*章')
    if ($chapterMatch.Success) {
        $firstChapter = [regex]::Escape($chapterMatch.Groups[1].Value)
        $lastChapter = [regex]::Escape($chapterMatch.Groups[2].Value)
        $chapterPattern = "(?<!\d)$firstChapter\s*[-—–－~至到]\s*$lastChapter\s*章?"
        return @($sourceFiles | Where-Object { [regex]::IsMatch($_.BaseName, $chapterPattern) }).Count -gt 0
    }

    return $false
}

foreach ($requiredPath in @($statusPath, $indexPath, $batchRoot)) {
    if (-not (Test-Path -LiteralPath $requiredPath)) {
        Write-Error "缺少必需的档案路径：$requiredPath"
        exit 2
    }
}

$statusText = [System.IO.File]::ReadAllText($statusPath)
$indexRows = @(Import-Csv -LiteralPath $indexPath -Delimiter "`t" -Encoding UTF8)
$batchFiles = @(Get-ChildItem -LiteralPath $batchRoot -Filter 'B*.md' -File)

$statusDateMatch = [regex]::Match($statusText, '截至\s*(20\d{2}-\d{2}-\d{2})')
$statusDate = $null
if ($statusDateMatch.Success) {
    $parsedDate = [datetime]::MinValue
    $dateParsed = [datetime]::TryParseExact(
        $statusDateMatch.Groups[1].Value,
        'yyyy-MM-dd',
        [Globalization.CultureInfo]::InvariantCulture,
        [Globalization.DateTimeStyles]::AssumeLocal,
        [ref]$parsedDate
    )
    if ($dateParsed) {
        $statusDate = $parsedDate.Date
        $ageInDays = ($AsOf.Date - $statusDate).Days
        if ($ageInDays -lt 0) {
            Add-Issue '警告' "当前状态日期 $($statusDate.ToString('yyyy-MM-dd')) 晚于检查日期。"
        }
        elseif ($ageInDays -gt $StaleAfterDays) {
            Add-Issue '警告' "当前状态已 $ageInDays 天未更新，建议确认学习目标和待答批次。"
        }
    }
}

if ($null -eq $statusDate) {
    Add-Issue '警告' '当前状态中未找到可识别的“截至 YYYY-MM-DD”日期。'
}

$examDates = @()
foreach ($line in ($statusText -split "`r?`n")) {
    if ($line -notmatch '(考试时间|考试日期|考试安排|考试前排程|准考证)') {
        continue
    }

    foreach ($dateMatch in [regex]::Matches($line, '(?<!\d)(20\d{2}-\d{2}-\d{2})(?!\d)')) {
        $dateValue = [datetime]::MinValue
        if ([datetime]::TryParseExact(
            $dateMatch.Groups[1].Value,
            'yyyy-MM-dd',
            [Globalization.CultureInfo]::InvariantCulture,
            [Globalization.DateTimeStyles]::AssumeLocal,
            [ref]$dateValue
        )) {
            $examDates += $dateValue.Date
        }
    }
}

$overdueExamDates = @($examDates | Where-Object { $_ -lt $AsOf.Date } | Sort-Object -Unique)
foreach ($examDate in $overdueExamDates) {
    Add-Issue '警告' "当前状态仍包含已过考试日期 $($examDate.ToString('yyyy-MM-dd'))，请确认是否属于当前备考周期。"
}

$indexByQuestion = @{}
foreach ($row in $indexRows) {
    $questionNumber = Get-QuestionNumber ([string]$row.'T编号')
    if ($null -eq $questionNumber) {
        Add-Issue '错误' "题目索引存在无效题号：$($row.'T编号')"
        continue
    }

    $key = [string]$questionNumber
    if ($indexByQuestion.ContainsKey($key)) {
        Add-Issue '错误' "题目索引中的题号 $($row.'T编号') 重复。"
        continue
    }
    $indexByQuestion[$key] = $row

    $references = @(([string]$row.'批次文件' -split '[;；]') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    foreach ($reference in $references) {
        $relativeReference = $reference -replace '/', [IO.Path]::DirectorySeparatorChar
        $targetPath = Join-Path $archiveRoot $relativeReference
        if (-not (Test-Path -LiteralPath $targetPath -PathType Leaf)) {
            Add-Issue '错误' "题目 $($row.'T编号') 指向不存在的档案文件：$reference"
        }
    }
}

$headingsByQuestion = @{}
$batchNumberByFile = @{}
foreach ($batchFile in $batchFiles) {
    $batchText = [System.IO.File]::ReadAllText($batchFile.FullName)
    $batchNameMatch = [regex]::Match($batchFile.Name, '^B(\d+)')
    if ($batchNameMatch.Success) {
        $batchNumberByFile[$batchFile.Name] = [int]$batchNameMatch.Groups[1].Value
    }

    foreach ($heading in [regex]::Matches($batchText, '(?m)^#{1,6}\s+T0*(\d+)\b')) {
        $questionNumber = [int]$heading.Groups[1].Value
        $key = [string]$questionNumber
        if (-not $headingsByQuestion.ContainsKey($key)) {
            $headingsByQuestion[$key] = [System.Collections.Generic.List[string]]::new()
        }
        $headingsByQuestion[$key].Add($batchFile.Name)
    }
}

foreach ($questionKey in $headingsByQuestion.Keys) {
    $headingFiles = @($headingsByQuestion[$questionKey] | Select-Object -Unique)
    if ($headingFiles.Count -gt 1) {
        Add-Issue '警告' "题号 T$($questionKey.PadLeft(2, '0')) 在多个批次中以题目标题出现：$($headingFiles -join ', ')。"
    }

    if (-not $indexByQuestion.ContainsKey($questionKey)) {
        Add-Issue '错误' "批次中存在题目标题 T$($questionKey.PadLeft(2, '0'))，但题目索引没有该题。"
        continue
    }

    $row = $indexByQuestion[$questionKey]
    $referencedBatchFiles = @(([string]$row.'批次文件' -split '[;；]') |
        ForEach-Object { [IO.Path]::GetFileName($_.Trim()) } |
        Where-Object { $_ })
    $hasMatchingBatch = @($headingFiles | Where-Object { $referencedBatchFiles -contains $_ }).Count -gt 0
    if (-not $hasMatchingBatch) {
        Add-Issue '错误' "题号 T$($questionKey.PadLeft(2, '0')) 的索引没有指向实际包含该题标题的批次。"
    }
}

$latestBatch = $null
if ($batchFiles.Count -gt 0) {
    $latestBatch = $batchFiles |
        Sort-Object {
            $match = [regex]::Match($_.Name, '^B(\d+)')
            if ($match.Success) { [int]$match.Groups[1].Value } else { 0 }
        } -Descending |
        Select-Object -First 1
}

if ($null -ne $latestBatch) {
    $latestText = [System.IO.File]::ReadAllText($latestBatch.FullName)
    $latestNumberMatch = [regex]::Match($latestBatch.Name, '^B(\d+)')
    $latestBatchNumber = [int]$latestNumberMatch.Groups[1].Value
    $latestQuestionNumbers = @(
        [regex]::Matches($latestText, '(?m)^#{1,6}\s+T0*(\d+)\b') |
            ForEach-Object { [int]$_.Groups[1].Value } |
            Sort-Object -Unique
    )
    $latestSections = @([regex]::Matches(
        $latestText,
        '(?ms)^#{1,6}\s+T0*(\d+)\b(.*?)(?=^#{1,6}\s+T0*\d+\b|\z)'
    ))
    $sourceCitationCount = 0
    $sourceFileMatchCount = 0
    $correctCount = 0
    $wrongCount = 0
    $abnormalCount = 0

    if ($latestQuestionNumbers.Count -eq 0) {
        Add-Issue '警告' "$($latestBatch.Name) 没有可识别的题目标题，本批按旧档案格式跳过题号核对。"
    }
    else {
        foreach ($questionNumber in $latestQuestionNumbers) {
            $key = [string]$questionNumber
            if (-not $indexByQuestion.ContainsKey($key)) {
                Add-Issue '错误' "$($latestBatch.Name) 中的 T$($questionNumber.ToString('00')) 未登记到题目索引。"
                continue
            }

            $row = $indexByQuestion[$key]
            $hasLatestBatchReference = @(([string]$row.'批次文件' -split '[;；]') |
                ForEach-Object { [IO.Path]::GetFileName($_.Trim()) } |
                Where-Object { $_ -eq $latestBatch.Name }).Count -gt 0
            if (-not $hasLatestBatchReference) {
                Add-Issue '错误' "题目索引中的 T$($questionNumber.ToString('00')) 未关联最新批次 $($latestBatch.Name)。"
            }
        }

        $firstQuestion = ($latestQuestionNumbers | Measure-Object -Minimum).Minimum
        $lastQuestion = ($latestQuestionNumbers | Measure-Object -Maximum).Maximum
        $expectedCount = $lastQuestion - $firstQuestion + 1
        if ($latestQuestionNumbers.Count -ne $expectedCount) {
            Add-Issue '警告' "$($latestBatch.Name) 的题号范围 T$($firstQuestion.ToString('00'))–T$($lastQuestion.ToString('00')) 存在间隔。"
        }

        foreach ($section in $latestSections) {
            $questionNumber = [int]$section.Groups[1].Value
            $sectionText = $section.Groups[2].Value
            $sourceMatch = [regex]::Match(
                $sectionText,
                '(?m)^\s*(?:\*\*[\d. ]*)?出处(?:\*\*)?\s*[:：]\s*(.+)$'
            )
            if (-not $sourceMatch.Success) {
                Add-Issue '错误' "$($latestBatch.Name) 的 T$($questionNumber.ToString('00')) 缺少出处记录。"
            }
            else {
                $sourceCitationCount++
                if (Test-LocalSourceCitation $sourceMatch.Groups[1].Value) {
                    $sourceFileMatchCount++
                }
                else {
                    Add-Issue '警告' "$($latestBatch.Name) 的 T$($questionNumber.ToString('00')) 出处未匹配到 tmp/pdfs 文件名，需人工核对来源清单。"
                }
            }
        }

        if ($latestText -match '(?i)状态\s*[:：]\s*已批改') {
            foreach ($section in $latestSections) {
                $questionNumber = [int]$section.Groups[1].Value
                $answerMatch = [regex]::Match(
                    $section.Groups[2].Value,
                    '(?m)^\s*\*\*1\.\s*答案\*\*\s*[:：]\s*(.+)$'
                )
                if (-not $answerMatch.Success) {
                    Add-Issue '警告' "$($latestBatch.Name) 的 T$($questionNumber.ToString('00')) 缺少可识别的批改判定行，跳过得分核对。"
                    continue
                }

                $decisionMatch = [regex]::Match($answerMatch.Groups[1].Value, '正确答案[^；;，,]*[；;，,]\s*([^。]+)')
                if (-not $decisionMatch.Success) {
                    Add-Issue '警告' "$($latestBatch.Name) 的 T$($questionNumber.ToString('00')) 判定格式未识别，跳过该题得分核对。"
                    continue
                }

                $decision = $decisionMatch.Groups[1].Value
                if ($decision -match '异常题') {
                    $abnormalCount++
                }
                elseif ($decision -match '错题|错误') {
                    $wrongCount++
                }
                elseif ($decision -match '正确') {
                    $correctCount++
                }
                else {
                    Add-Issue '警告' "$($latestBatch.Name) 的 T$($questionNumber.ToString('00')) 判定未识别为正确、错误或异常。"
                }
            }

            $scoreMatch = [regex]::Match($latestText, '(?:本批得分|本批)\s*\*{0,2}\s*(\d+)\s*/\s*(\d+)')
            if ($scoreMatch.Success -and ($correctCount + $wrongCount) -gt 0) {
                $recordedCorrect = [int]$scoreMatch.Groups[1].Value
                $recordedTotal = [int]$scoreMatch.Groups[2].Value
                $effectiveCount = $correctCount + $wrongCount
                if ($recordedCorrect -ne $correctCount -or $recordedTotal -ne $effectiveCount) {
                    Add-Issue '错误' "$($latestBatch.Name) 记录得分 $recordedCorrect/$recordedTotal，与逐题判定 $correctCount/$effectiveCount 不一致。"
                }
            }
            elseif (($correctCount + $wrongCount) -gt 0) {
                Add-Issue '警告' "$($latestBatch.Name) 缺少可识别的本批得分摘要，跳过统计核对。"
            }
        }
    }

    if ($latestText -match '(?i)状态\s*[:：]\s*待作答') {
        if ($latestText -match '(?i)(正确答案|参考答案|答案解析|选项解析)') {
            Add-Issue '错误' "$($latestBatch.Name) 标记为待作答，但正文出现答案或解析标记。"
        }
        else {
            Add-Issue '通过' "$($latestBatch.Name) 标记为待作答，未发现答案或解析标记。"
        }
    }
}

$structuredQuestionCount = $headingsByQuestion.Count
$errorCount = @($issues | Where-Object Severity -eq '错误').Count
$warningCount = @($issues | Where-Object Severity -eq '警告').Count

Write-Output "档案检查日期：$($AsOf.ToString('yyyy-MM-dd'))"
Write-Output "批次文件：$($batchFiles.Count)；索引题号：$($indexRows.Count)；含独立题目标题的题号：$structuredQuestionCount"
if ($statusText -match '(?m)^#\s+(.+)$') {
    Write-Output "学习档案：$($Matches[1].Trim())"
}
if ($null -ne $statusDate) {
    Write-Output "当前状态日期：$($statusDate.ToString('yyyy-MM-dd'))"
}
if ($statusText -match '(?m)^.*最近一批\s*(B\d+)\s*得分\s*([0-9]+/[0-9]+).*$') {
    Write-Output "最近练习：$($Matches[1])，得分 $($Matches[2])"
}
if ($null -ne $latestBatch) {
    Write-Output "最新批次文件：$($latestBatch.Name)"
    Write-Output "最新批次出处：$sourceFileMatchCount/$sourceCitationCount 条匹配本地题源文件名"
    if ($latestText -match '(?i)状态\s*[:：]\s*已批改') {
        Write-Output "最新批次统计：$correctCount 正确，$wrongCount 错误，$abnormalCount 异常"
    }
    if ($latestText -match '(?i)状态\s*[:：]\s*待作答') {
        if ($overdueExamDates.Count -gt 0) {
            Write-Output "建议下一步：确认当前备考周期，再决定如何处理 $($latestBatch.Name)。"
        }
        else {
            Write-Output "建议下一步：继续完成 $($latestBatch.Name)。"
        }
    }
}

foreach ($issue in $issues) {
    Write-Output "[$($issue.Severity)] $($issue.Message)"
}

Write-Output "检查结果：$errorCount 个错误，$warningCount 个待确认项。"
if ($errorCount -gt 0) {
    exit 1
}
